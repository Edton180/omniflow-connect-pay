<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Pedido de compra ao fornecedor.
 *
 * Situações: draft (rascunho, ainda se edita), sent (enviado ao fornecedor),
 * partial (chegou parte), received (chegou tudo) e cancelled. O recebimento dá
 * entrada no estoque pelo StockService::purchaseEntry, então custo médio,
 * histórico e loja funcionam como na entrada de nota.
 */
class PurchaseOrderService
{
    public const STATUSES = ['draft', 'sent', 'partial', 'received', 'cancelled'];

    public function __construct(private readonly StockService $stock, private readonly PdvService $pdv) {}

    public function list(string $tenantId, ?string $status = null): array
    {
        return DB::table('purchase_orders')->where('tenant_id', $tenantId)
            ->when($status, fn ($q) => $q->where('status', $status))
            ->orderByDesc('number')->limit(200)->get()->map(fn ($r) => $this->row($r))->all();
    }

    public function get(string $tenantId, string $id): array
    {
        return $this->row($this->find($tenantId, $id));
    }

    /** Cria ou edita (só em rascunho). Itens: product_id, quantity, unit_cost. */
    public function save(Viewer $viewer, string $tenantId, array $d): array
    {
        $existing = ! empty($d['id']) ? $this->find($tenantId, (string) $d['id']) : null;
        if ($existing && $existing->status !== 'draft') {
            throw new InvalidArgumentException('Só pedido em rascunho pode ser editado.');
        }
        $storeId = ($d['store_id'] ?? null) ?: null;
        if ($storeId) {
            $this->pdv->store($tenantId, $storeId);
        }
        $items = $this->items($tenantId, (array) ($d['items'] ?? []));
        $row = [
            'store_id' => $storeId,
            'supplier_name' => mb_substr(trim((string) ($d['supplier_name'] ?? '')), 0, 200) ?: null,
            'supplier_document' => preg_replace('/\D/', '', (string) ($d['supplier_document'] ?? '')) ?: null,
            'supplier_contact' => mb_substr(trim((string) ($d['supplier_contact'] ?? '')), 0, 200) ?: null,
            'expected_at' => ! empty($d['expected_at']) ? Carbon::parse($d['expected_at'])->toDateString() : null,
            'items' => json_encode($items, JSON_UNESCAPED_UNICODE),
            'total' => $this->total($items),
            'notes' => $d['notes'] ?? null,
            'updated_at' => now()->utc(),
        ];
        if ($existing) {
            DB::table('purchase_orders')->where('id', $existing->id)->update($row);

            return $this->get($tenantId, $existing->id);
        }

        return DB::transaction(function () use ($row, $tenantId, $viewer) {
            $number = (int) DB::table('purchase_orders')->where('tenant_id', $tenantId)->lockForUpdate()->max('number') + 1;
            $id = Schema::newId();
            DB::table('purchase_orders')->insert($row + [
                'id' => $id, 'tenant_id' => $tenantId, 'number' => $number, 'status' => 'draft',
                'created_by' => $viewer->id ?: null, 'created_at' => now()->utc(),
            ]);

            return $this->get($tenantId, $id);
        });
    }

    /** Marca como enviado ao fornecedor (o pedido deixa de ser editável). */
    public function send(string $tenantId, string $id): array
    {
        $po = $this->find($tenantId, $id);
        if ($po->status !== 'draft') {
            throw new InvalidArgumentException('Este pedido já foi enviado.');
        }
        DB::table('purchase_orders')->where('id', $id)->update(['status' => 'sent', 'sent_at' => now()->utc(), 'updated_at' => now()->utc()]);

        return $this->get($tenantId, $id);
    }

    /** Cancela o que ainda não chegou. O que já entrou no estoque continua lá. */
    public function cancel(string $tenantId, string $id): array
    {
        $po = $this->find($tenantId, $id);
        if (in_array($po->status, ['received', 'cancelled'], true)) {
            throw new InvalidArgumentException('Este pedido já está encerrado.');
        }
        DB::table('purchase_orders')->where('id', $id)->update(['status' => 'cancelled', 'updated_at' => now()->utc()]);

        return $this->get($tenantId, $id);
    }

    /**
     * Recebe a mercadoria: $lines = [{product_id, quantity, unit_cost?}]. Sem linhas,
     * recebe tudo o que falta. Dá entrada no estoque e atualiza o pedido.
     */
    public function receive(Viewer $viewer, string $tenantId, string $id, array $lines = [], array $nf = []): array
    {
        return DB::transaction(function () use ($viewer, $tenantId, $id, $lines, $nf) {
            $po = DB::table('purchase_orders')->where('tenant_id', $tenantId)->where('id', $id)->lockForUpdate()->first();
            if (! $po) {
                throw new InvalidArgumentException('Pedido de compra não encontrado.');
            }
            if (! in_array($po->status, ['draft', 'sent', 'partial'], true)) {
                throw new InvalidArgumentException('Este pedido já está encerrado.');
            }
            $items = json_decode((string) $po->items, true) ?: [];
            $wanted = [];
            if ($lines) {
                foreach ($lines as $l) {
                    $q = round((float) ($l['quantity'] ?? 0), 3);
                    if ($q > 0) {
                        $wanted[(string) ($l['product_id'] ?? '')] = ['quantity' => $q, 'unit_cost' => $l['unit_cost'] ?? null];
                    }
                }
            } else {
                foreach ($items as $i) {
                    $missing = round((float) $i['quantity'] - (float) ($i['received'] ?? 0), 3);
                    if ($missing > 0) {
                        $wanted[$i['product_id']] = ['quantity' => $missing, 'unit_cost' => null];
                    }
                }
            }
            if (! $wanted) {
                throw new InvalidArgumentException('Informe o que chegou.');
            }
            $entryItems = [];
            foreach ($items as &$i) {
                $w = $wanted[$i['product_id']] ?? null;
                if (! $w) {
                    continue;
                }
                $cost = $w['unit_cost'] !== null && $w['unit_cost'] !== '' ? round((float) $w['unit_cost'], 4) : (float) $i['unit_cost'];
                $i['received'] = round((float) ($i['received'] ?? 0) + $w['quantity'], 3);
                $entryItems[] = ['product_id' => $i['product_id'], 'quantity' => $w['quantity'], 'unit_cost' => $cost];
                unset($wanted[$i['product_id']]);
            }
            unset($i);
            if ($wanted) {
                throw new InvalidArgumentException('Há item recebido que não está no pedido.');
            }
            $entry = $this->stock->purchaseEntry($viewer, $tenantId, [
                'store_id' => $po->store_id, 'supplier_name' => $po->supplier_name, 'supplier_document' => $po->supplier_document,
                'nf_key' => $nf['nf_key'] ?? null, 'nf_number' => $nf['nf_number'] ?? null,
                'notes' => 'Pedido de compra nº '.$po->number, 'purchase_order_id' => $po->id, 'items' => $entryItems,
                'conference' => $nf['conference'] ?? null,
            ]);
            $complete = collect($items)->every(fn ($i) => (float) ($i['received'] ?? 0) + 0.0005 >= (float) $i['quantity']);
            DB::table('purchase_orders')->where('id', $po->id)->update([
                'items' => json_encode($items, JSON_UNESCAPED_UNICODE),
                'status' => $complete ? 'received' : 'partial',
                'received_at' => $complete ? now()->utc() : null,
                'sent_at' => $po->sent_at ?? now()->utc(),
                'updated_at' => now()->utc(),
            ]);

            return $this->get($tenantId, $po->id) + ['entry' => $entry];
        });
    }

    /**
     * Rascunhos a partir da lista "Repor estoque": um pedido por fornecedor, com a
     * quantidade sugerida e o custo atual. Produtos sem fornecedor vão num pedido só.
     */
    public function fromRestock(Viewer $viewer, string $tenantId, ?array $productIds = null): array
    {
        $low = $this->stock->restockReport($tenantId)['low_stock'];
        if ($productIds !== null) {
            $low = array_values(array_filter($low, fn ($p) => in_array($p['id'], $productIds, true)));
        }
        $low = array_values(array_filter($low, fn ($p) => $p['suggested_quantity'] > 0));
        if (! $low) {
            throw new InvalidArgumentException('Nenhum produto precisa de reposição agora.');
        }
        $groups = [];
        foreach ($low as $p) {
            $groups[$p['supplier_name'] ?: ''][] = ['product_id' => $p['id'], 'quantity' => $p['suggested_quantity'], 'unit_cost' => $p['cost_price']];
        }
        $out = [];
        foreach ($groups as $supplier => $items) {
            $out[] = $this->save($viewer, $tenantId, ['supplier_name' => $supplier ?: null, 'items' => $items, 'notes' => 'Gerado pela lista de reposição.']);
        }

        return $out;
    }

    // ------------------------------------------------------------------ apoio

    private function items(string $tenantId, array $raw): array
    {
        $raw = array_values($raw);
        if (! $raw) {
            throw new InvalidArgumentException('Inclua ao menos um produto no pedido.');
        }
        $ids = array_values(array_unique(array_filter(array_column($raw, 'product_id'))));
        $products = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', $ids)->get()->keyBy('id');
        $out = [];
        foreach ($raw as $i) {
            $p = $products[(string) ($i['product_id'] ?? '')] ?? null;
            if (! $p) {
                throw new InvalidArgumentException('Produto não encontrado.');
            }
            if (($p->product_type ?? 'product') === 'service') {
                throw new InvalidArgumentException('"'.$p->name.'" é serviço e não entra em pedido de compra.');
            }
            $qty = round((float) ($i['quantity'] ?? 0), 3);
            $cost = round((float) ($i['unit_cost'] ?? $p->cost_price ?? 0), 4);
            if ($qty <= 0 || $cost < 0) {
                throw new InvalidArgumentException('Cada item precisa de quantidade maior que zero e custo válido.');
            }
            if (isset($out[$p->id])) {
                $out[$p->id]['quantity'] = round($out[$p->id]['quantity'] + $qty, 3);

                continue;
            }
            $out[$p->id] = ['product_id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'supplier_code' => $p->supplier_code ?? null,
                'quantity' => $qty, 'unit_cost' => $cost, 'received' => 0];
        }

        return array_values($out);
    }

    private function total(array $items): float
    {
        return round(array_sum(array_map(fn ($i) => $i['quantity'] * $i['unit_cost'], $items)), 2);
    }

    private function find(string $tenantId, string $id): object
    {
        $po = DB::table('purchase_orders')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $po) {
            throw new InvalidArgumentException('Pedido de compra não encontrado.');
        }

        return $po;
    }

    private function row(object $r): array
    {
        $a = (array) $r;
        $a['items'] = json_decode((string) $r->items, true) ?: [];

        return $a;
    }
}
