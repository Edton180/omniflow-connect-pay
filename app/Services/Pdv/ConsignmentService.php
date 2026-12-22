<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Consignado: a mercadoria sai do estoque com o cliente (revendedora, sacoleira) sem ser venda.
 * No acerto, aberto no caixa, tudo volta ao estoque e a venda baixa só o que foi vendido;
 * "Tudo voltou" encerra sem venda. Ver docs/pdv/consignado.md.
 */
class ConsignmentService
{
    public function __construct(private readonly PdvService $pdv) {}

    public function create(Viewer $viewer, string $tenantId, array $in): array
    {
        $perms = $this->pdv->permissions($viewer, $tenantId);
        if (! $perms['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para criar vendas.');
        }
        $contact = ! empty($in['contact_id']) ? DB::table('contacts')->where('id', $in['contact_id'])->where('tenant_id', $tenantId)->first(['id', 'name']) : null;
        if (! $contact) {
            throw new InvalidArgumentException('Escolha o cliente que leva o consignado.');
        }
        $raw = array_values(array_filter((array) ($in['items'] ?? []), 'is_array'));
        if (! $raw) {
            throw new InvalidArgumentException('Lance ao menos um produto no consignado.');
        }
        $products = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', array_filter(array_column($raw, 'product_id')))->get()->keyBy('id');
        $items = [];
        foreach ($raw as $i) {
            $p = $products[$i['product_id'] ?? ''] ?? null;
            if (! $p) {
                throw new InvalidArgumentException('Consignado leva só produtos do cadastro (sem item avulso).');
            }
            if (in_array($p->product_type ?? 'product', ['service', 'variable'], true)) {
                throw new InvalidArgumentException('"'.$p->name.'" não pode ir em consignado (serviço ou produto com variações sem escolher a variação).');
            }
            $qty = round((float) ($i['quantity'] ?? 0), 3);
            if ($qty <= 0) {
                throw new InvalidArgumentException('A quantidade de cada item deve ser maior que zero.');
            }
            $price = round((float) ($i['unit_price'] ?? $p->unit_price), 2);
            if ($price < 0 || (! $perms['can_change_price'] && abs($price - (float) $p->unit_price) > 0.001)) {
                $price = round((float) $p->unit_price, 2);
            }
            $items[] = ['product_id' => $p->id, 'description' => mb_substr(trim((string) ($i['description'] ?? '')) ?: $p->name, 0, 500),
                'quantity' => $qty, 'unit_price' => $price, 'discount' => 0, 'sold' => 0];
        }
        $storeId = ! empty($in['store_id']) && DB::table('stores')->where('id', $in['store_id'])->where('tenant_id', $tenantId)->exists() ? (string) $in['store_id'] : null;
        $due = ! empty($in['due_date']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $in['due_date']) ? (string) $in['due_date'] : null;

        $id = DB::transaction(function () use ($viewer, $tenantId, $contact, $items, $storeId, $due, $in) {
            $number = (int) DB::table('pdv_consignments')->where('tenant_id', $tenantId)->lockForUpdate()->max('number') + 1;
            $id = Schema::newId();
            DB::table('pdv_consignments')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId, 'number' => $number, 'created_by' => $viewer->id,
                'contact_id' => $contact->id, 'contact_name' => $contact->name, 'items' => json_encode($items, JSON_UNESCAPED_UNICODE),
                'total' => round(array_sum(array_map(fn ($i) => $i['quantity'] * $i['unit_price'], $items)), 2), 'due_date' => $due,
                'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 2000) ?: null, 'status' => 'open', 'created_at' => now(), 'updated_at' => now(),
            ]);
            foreach ($items as $i) {
                $this->move($tenantId, $id, $i['product_id'], -$i['quantity'], 'exit', $viewer, $storeId, "Consignado nº {$number} · {$contact->name}");
            }

            return $id;
        });

        return $this->get($tenantId, $id);
    }

    public function list(string $tenantId, ?string $status, ?string $search): array
    {
        return DB::table('pdv_consignments')->where('tenant_id', $tenantId)
            ->when($status === 'late', fn ($q) => $q->where('status', 'open')->where('due_date', '<', now()->toDateString()))
            ->when($status && $status !== 'late', fn ($q) => $q->where('status', $status))
            ->when($search, fn ($q) => $q->where(fn ($w) => $w->where('contact_name', 'like', '%'.$search.'%')->orWhere('number', (int) $search)))
            ->orderByDesc('number')->limit(200)->get()->map(fn ($r) => $this->row($r))->all();
    }

    public function get(string $tenantId, string $id): array
    {
        return $this->row($this->find($tenantId, $id)) + ['company' => DB::table('tenants')->where('id', $tenantId)->value('name')];
    }

    /** "Tudo voltou": encerra sem venda e devolve tudo ao estoque. */
    public function close(Viewer $viewer, string $tenantId, string $id): array
    {
        if (! $this->pdv->permissions($viewer, $tenantId)['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para criar vendas.');
        }
        DB::transaction(function () use ($viewer, $tenantId, $id) {
            $c = DB::table('pdv_consignments')->where('id', $id)->where('tenant_id', $tenantId)->where('status', 'open')->lockForUpdate()->first()
                ?? throw new InvalidArgumentException('Este consignado já foi acertado ou encerrado.');
            $this->giveBack($c, $viewer);
            DB::table('pdv_consignments')->where('id', $id)->update(['status' => 'returned', 'settled_at' => now(), 'updated_at' => now()]);
        });

        return $this->get($tenantId, $id);
    }

    /**
     * Acerto pelo caixa (dentro da transação da venda): tudo volta ao estoque e a venda, gravada em seguida,
     * baixa só o que o cliente vendeu. Guarda quanto de cada item foi vendido. Só um caixa acerta.
     */
    public function claim(string $tenantId, string $id, array $saleItems, Viewer $viewer, ?string $contactId, ?string $storeId): bool
    {
        $c = DB::table('pdv_consignments')->where('id', $id)->where('tenant_id', $tenantId)->where('status', 'open')->lockForUpdate()->first();
        if (! $c) {
            return false;
        }
        // A venda do acerto é do mesmo cliente e da mesma loja do consignado (dívida e estoque no lugar certo)
        if ($contactId !== $c->contact_id) {
            throw new InvalidArgumentException('O acerto do consignado precisa ser no nome de '.$c->contact_name.'.');
        }
        if (($storeId ?: null) !== $c->store_id) {
            throw new InvalidArgumentException('Faça o acerto na mesma loja de onde o consignado saiu.');
        }
        $items = json_decode((string) $c->items, true) ?: [];
        $lines = array_map(fn ($i, $n) => $i + ['line' => $n], $items, array_keys($items));
        [$rest, , $took] = QuoteService::remaining(['items' => $lines], $saleItems);
        if ($took <= 0) {
            throw new InvalidArgumentException('Esta venda não leva nenhum item do consignado. Se tudo voltou, use "Tudo voltou" em Consignados.');
        }
        // O que sobrou de cada linha é o que voltou; a diferença foi vendida
        $back = array_column($rest, 'quantity', 'line');
        foreach ($items as $n => &$i) {
            $i['sold'] = round($i['quantity'] - (float) ($back[$n] ?? 0), 3);
        }
        unset($i);
        $this->giveBack($c, $viewer);
        DB::table('pdv_consignments')->where('id', $id)->update(['status' => 'settled', 'items' => json_encode($items, JSON_UNESCAPED_UNICODE),
            'settled_at' => now(), 'updated_at' => now()]);

        return true;
    }

    /** Liga a venda do acerto ao consignado. */
    public function link(string $tenantId, string $id, string $orderId, float $total): void
    {
        DB::table('pdv_consignments')->where('id', $id)->where('tenant_id', $tenantId)->where('status', 'settled')->whereNull('order_id')
            ->update(['order_id' => $orderId, 'sold_total' => round($total, 2), 'updated_at' => now()]);
    }

    private function giveBack(object $c, Viewer $viewer): void
    {
        foreach (json_decode((string) $c->items, true) ?: [] as $i) {
            $this->move($c->tenant_id, $c->id, $i['product_id'], (float) $i['quantity'], 'return', $viewer, $c->store_id, "Volta do consignado nº {$c->number}");
        }
    }

    /**
     * Estoque da loja só quando o produto já é controlado nela, como nas vendas (a venda do acerto segue a mesma regra).
     * Os movimentos levam o id do consignado: a volta ("return") repõe os mesmos lotes de onde a saída tirou.
     */
    private function move(string $tenantId, string $consignmentId, string $productId, float $delta, string $type, Viewer $viewer, ?string $storeId, string $reason): void
    {
        $tracked = $storeId && DB::table('store_inventory')->where('store_id', $storeId)->where('product_id', $productId)->exists();
        $this->pdv->moveStock($tenantId, $productId, $delta, $type, $viewer, $consignmentId, $tracked ? $storeId : null, $reason);
    }

    private function find(string $tenantId, string $id): object
    {
        return DB::table('pdv_consignments')->where('id', $id)->where('tenant_id', $tenantId)->first()
            ?? throw new InvalidArgumentException('Consignado não encontrado.');
    }

    private function row(object $r): array
    {
        $due = $r->due_date ? substr((string) $r->due_date, 0, 10) : null;

        return ['id' => $r->id, 'number' => (int) $r->number, 'status' => $r->status, 'store_id' => $r->store_id,
            'late' => $r->status === 'open' && $due && $due < now()->toDateString(),
            'contact_id' => $r->contact_id, 'contact_name' => $r->contact_name, 'items' => json_decode((string) $r->items, true) ?: [],
            'total' => (float) $r->total, 'sold_total' => (float) $r->sold_total, 'due_date' => $due, 'notes' => $r->notes,
            'order_id' => $r->order_id, 'settled_at' => $r->settled_at, 'created_at' => $r->created_at];
    }
}
