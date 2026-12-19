<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Mesas e comandas do restaurante (referência: Sischef). O garçom abre a mesa, lança os itens
 * (com observação, ex.: "sem cebola"), a cozinha acompanha na tela dela, e o caixa fecha a conta:
 * a mesa vira uma venda normal do PDV (estoque, cashback, nota e caixa iguais ao balcão),
 * com a taxa de serviço opcional como item à parte.
 */
class TabService
{
    public const KITCHEN = ['pending', 'preparing', 'ready', 'delivered', 'cancelled'];

    public function __construct(private readonly PdvService $pdv) {}

    public function list(string $tenantId, ?string $storeId, string $status = 'open'): array
    {
        $tabs = DB::table('pdv_tabs')->where('tenant_id', $tenantId)->where('status', $status)
            ->when($storeId, fn ($q) => $q->where('store_id', $storeId))
            ->when($status !== 'open', fn ($q) => $q->where('closed_at', '>=', now()->subDays(2)))
            ->orderBy('kind')->orderByRaw('LENGTH(number), number')->limit(300)->get();
        $items = DB::table('pdv_tab_items')->whereIn('tab_id', $tabs->pluck('id'))->orderBy('created_at')->get()->groupBy('tab_id');
        $names = DB::table('profiles')->whereIn('id', $tabs->pluck('waiter_id')->filter())->pluck('full_name', 'id');

        return $tabs->map(fn ($t) => $this->shape($t, $items[$t->id] ?? collect(), $names))->all();
    }

    public function get(string $tenantId, string $id): array
    {
        $tab = $this->row($tenantId, $id);
        $names = DB::table('profiles')->where('id', $tab->waiter_id)->pluck('full_name', 'id');
        $items = DB::table('pdv_tab_items')->where('tab_id', $id)->orderBy('created_at')->get();
        $bill = $this->saleItems($tenantId, $items->where('kitchen_status', '!=', 'cancelled'));

        // bill_subtotal: o que a venda vai cobrar (promoções do produto já aplicadas), antes da taxa e do desconto
        return $this->shape($tab, $items, $names) + [
            'bill_subtotal' => round(array_sum(array_map(fn ($i) => $i['quantity'] * $i['unit_price'] - $i['discount'], $bill)), 2),
        ];
    }

    public function open(Viewer $viewer, string $tenantId, array $in): array
    {
        $this->need($viewer, $tenantId);
        $kind = ($in['kind'] ?? 'table') === 'tab' ? 'tab' : 'table';
        $number = mb_substr(trim((string) ($in['number'] ?? '')), 0, 20);
        if ($number === '') {
            throw new InvalidArgumentException('Informe o número da mesa ou da comanda.');
        }
        $storeId = $in['store_id'] ?? null;
        if ($storeId && ! DB::table('stores')->where('id', $storeId)->where('tenant_id', $tenantId)->exists()) {
            throw new InvalidArgumentException('Loja não encontrada.');
        }
        foreach (['waiter_id' => 'profiles', 'contact_id' => 'contacts'] as $field => $table) {
            if (! empty($in[$field]) && ! DB::table($table)->where('id', $in[$field])->where('tenant_id', $tenantId)->exists()) {
                throw new InvalidArgumentException($field === 'waiter_id' ? 'Garçom não encontrado.' : 'Cliente não encontrado.');
            }
        }
        $id = Schema::newId();
        DB::transaction(function () use ($id, $viewer, $tenantId, $storeId, $kind, $number, $in) {
            $busy = DB::table('pdv_tabs')->where('tenant_id', $tenantId)->where('status', 'open')->where('kind', $kind)->where('number', $number)
                ->where(fn ($q) => $storeId ? $q->where('store_id', $storeId) : $q->whereNull('store_id'))->lockForUpdate()->exists();
            if ($busy) {
                throw new InvalidArgumentException(($kind === 'tab' ? 'A comanda ' : 'A mesa ').$number.' já está aberta.');
            }
            DB::table('pdv_tabs')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId, 'kind' => $kind, 'number' => $number, 'status' => 'open',
                'people' => max(1, min(99, (int) ($in['people'] ?? 1))), 'waiter_id' => $in['waiter_id'] ?? null, 'contact_id' => $in['contact_id'] ?? null,
                'notes' => isset($in['notes']) ? mb_substr((string) $in['notes'], 0, 500) : null, 'opened_by' => $viewer->id, 'opened_at' => now(), 'updated_at' => now(),
            ]);
        });

        return $this->get($tenantId, $id);
    }

    /** Muda pessoas, garçom, cliente e observação da mesa aberta. */
    public function update(Viewer $viewer, string $tenantId, string $id, array $in): array
    {
        $this->need($viewer, $tenantId);
        $this->openRow($tenantId, $id);
        $fields = ['updated_at' => now()];
        if (isset($in['people'])) {
            $fields['people'] = max(1, min(99, (int) $in['people']));
        }
        foreach (['waiter_id' => 'profiles', 'contact_id' => 'contacts'] as $field => $table) {
            if (array_key_exists($field, $in)) {
                if ($in[$field] && ! DB::table($table)->where('id', $in[$field])->where('tenant_id', $tenantId)->exists()) {
                    throw new InvalidArgumentException('Não encontrado nesta empresa.');
                }
                $fields[$field] = $in[$field] ?: null;
            }
        }
        if (array_key_exists('notes', $in)) {
            $fields['notes'] = $in['notes'] ? mb_substr((string) $in['notes'], 0, 500) : null;
        }
        DB::table('pdv_tabs')->where('id', $id)->update($fields);

        return $this->get($tenantId, $id);
    }

    /** @param list<array{product_id?: string, description?: string, quantity: float, unit_price?: float, notes?: string}> $items */
    public function addItems(Viewer $viewer, string $tenantId, string $id, array $items): array
    {
        $this->need($viewer, $tenantId);
        $this->openRow($tenantId, $id);
        $products = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', array_filter(array_column($items, 'product_id')))->get()->keyBy('id');
        $rows = [];
        foreach ($items as $i) {
            $qty = round((float) ($i['quantity'] ?? 0), 3);
            if ($qty <= 0) {
                throw new InvalidArgumentException('A quantidade de cada item deve ser maior que zero.');
            }
            $product = ! empty($i['product_id']) ? ($products[$i['product_id']] ?? null) : null;
            if (! empty($i['product_id']) && ! $product) {
                throw new InvalidArgumentException('Produto não encontrado.');
            }
            if ($product && ($product->product_type ?? '') === 'variable') {
                throw new InvalidArgumentException('"'.$product->name.'" tem variações: escolha o tamanho/cor.');
            }
            $desc = trim((string) ($i['description'] ?? '')) ?: ($product->name ?? '');
            if ($desc === '') {
                throw new InvalidArgumentException('Informe a descrição de cada item.');
            }
            // Preço de referência para a conta parcial; ao fechar, o preço vem da regra do produto
            $price = $product ? PriceRules::apply($product, $qty)['unit_price'] : round(max(0, (float) ($i['unit_price'] ?? 0)), 2);
            $rows[] = [
                'id' => Schema::newId(), 'tenant_id' => $tenantId, 'tab_id' => $id, 'product_id' => $product->id ?? null,
                'description' => mb_substr($desc, 0, 500), 'quantity' => $qty, 'unit_price' => $price,
                'notes' => ! empty($i['notes']) ? mb_substr((string) $i['notes'], 0, 300) : null,
                'kitchen_status' => ! $product || (bool) ($product->kitchen ?? false) ? 'pending' : 'delivered',
                'created_by' => $viewer->id, 'created_at' => now(), 'updated_at' => now(),
            ];
        }
        if (! $rows) {
            throw new InvalidArgumentException('Escolha ao menos um item.');
        }
        DB::table('pdv_tab_items')->insert($rows);
        DB::table('pdv_tabs')->where('id', $id)->update(['updated_at' => now()]);

        return $this->get($tenantId, $id);
    }

    /** Andamento na cozinha (pending, preparing, ready, delivered) ou cancelamento do item. */
    public function setItemStatus(Viewer $viewer, string $tenantId, string $itemId, string $status): array
    {
        if (! in_array($status, self::KITCHEN, true)) {
            throw new InvalidArgumentException('Situação inválida.');
        }
        $item = DB::table('pdv_tab_items')->where('id', $itemId)->where('tenant_id', $tenantId)->first();
        if (! $item) {
            throw new InvalidArgumentException('Item não encontrado.');
        }
        $this->openRow($tenantId, $item->tab_id);
        if ($status === 'cancelled' && ! $this->pdv->permissions($viewer, $tenantId)['can_cancel_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para cancelar itens.');
        }
        DB::table('pdv_tab_items')->where('id', $itemId)->update(['kitchen_status' => $status, 'updated_at' => now()]);

        return $this->get($tenantId, $item->tab_id);
    }

    /** Fila da cozinha: itens das mesas abertas que ainda não foram entregues, do mais antigo para o mais novo. */
    public function kitchen(string $tenantId, ?string $storeId): array
    {
        return DB::table('pdv_tab_items as i')->join('pdv_tabs as t', 't.id', '=', 'i.tab_id')
            ->where('t.tenant_id', $tenantId)->where('t.status', 'open')->whereIn('i.kitchen_status', ['pending', 'preparing', 'ready'])
            ->when($storeId, fn ($q) => $q->where('t.store_id', $storeId))
            ->orderBy('i.created_at')->limit(300)
            ->get(['i.id', 'i.tab_id', 'i.description', 'i.quantity', 'i.notes', 'i.kitchen_status', 'i.created_at', 't.kind', 't.number'])
            ->map(fn ($r) => (array) $r + ['quantity' => (float) $r->quantity])->all();
    }

    /** Troca de mesa. Se a mesa de destino já está aberta, as contas são juntadas nela. */
    public function transfer(Viewer $viewer, string $tenantId, string $id, string $kind, string $number): array
    {
        $this->need($viewer, $tenantId);
        $kind = $kind === 'tab' ? 'tab' : 'table';
        $number = mb_substr(trim($number), 0, 20);
        if ($number === '') {
            throw new InvalidArgumentException('Informe a mesa ou comanda de destino.');
        }

        return DB::transaction(fn () => $this->transferLocked($tenantId, $id, $kind, $number));
    }

    private function transferLocked(string $tenantId, string $id, string $kind, string $number): array
    {
        DB::table('pdv_tabs')->where('id', $id)->where('tenant_id', $tenantId)->lockForUpdate()->first();
        $from = $this->openRow($tenantId, $id);
        $to = DB::table('pdv_tabs')->where('tenant_id', $tenantId)->where('status', 'open')->where('kind', $kind)->where('number', $number)
            ->where(fn ($q) => $from->store_id ? $q->where('store_id', $from->store_id) : $q->whereNull('store_id'))->where('id', '!=', $id)->lockForUpdate()->first();
        if (! $to) {
            DB::table('pdv_tabs')->where('id', $id)->update(['kind' => $kind, 'number' => $number, 'updated_at' => now()]);

            return $this->get($tenantId, $id);
        }
        DB::table('pdv_tab_items')->where('tab_id', $from->id)->update(['tab_id' => $to->id, 'updated_at' => now()]);
        DB::table('pdv_tabs')->where('id', $to->id)->update(['people' => min(99, (int) $to->people + (int) $from->people), 'updated_at' => now()]);
        DB::table('pdv_tabs')->where('id', $from->id)->update(['status' => 'cancelled', 'notes' => 'Juntada com '.$to->number, 'closed_at' => now(), 'updated_at' => now()]);

        return $this->get($tenantId, $to->id);
    }

    /** Fecha a conta: grava a venda no caixa aberto da loja da mesa e libera a mesa. */
    public function close(Viewer $viewer, string $tenantId, string $id, array $in): array
    {
        // Trava a mesa: dois cliques (ou dois caixas) no mesmo fechamento não podem gerar duas vendas
        return DB::transaction(fn () => $this->closeLocked($viewer, $tenantId, $id, $in));
    }

    private function closeLocked(Viewer $viewer, string $tenantId, string $id, array $in): array
    {
        $this->need($viewer, $tenantId);
        DB::table('pdv_tabs')->where('id', $id)->where('tenant_id', $tenantId)->lockForUpdate()->first();
        $tab = $this->openRow($tenantId, $id);
        $lines = DB::table('pdv_tab_items')->where('tab_id', $id)->where('kitchen_status', '!=', 'cancelled')->get();
        if ($lines->isEmpty()) {
            throw new InvalidArgumentException('A conta está vazia. Lance itens ou cancele a mesa.');
        }
        $register = DB::table('cash_registers')->where('tenant_id', $tenantId)->where('status', 'open')
            ->where(fn ($q) => $tab->store_id ? $q->where('store_id', $tab->store_id) : $q)->orderByDesc('opened_at')->value('id');
        if (! $register) {
            throw new InvalidArgumentException('Abra o caixa da loja para fechar a conta.');
        }
        $items = $this->saleItems($tenantId, $lines);
        $subtotal = round(array_sum(array_map(fn ($i) => $i['quantity'] * $i['unit_price'] - $i['discount'], $items)), 2);
        $feePercent = ! empty($in['service_fee']) ? app(LoyaltyService::class)->settings($tenantId)['service_fee_percent'] : 0.0;
        $fee = round($subtotal * $feePercent / 100, 2);
        if ($fee > 0) {
            $items[] = ['description' => 'Taxa de serviço ('.rtrim(rtrim(number_format($feePercent, 2, ',', ''), '0'), ',').'%)', 'quantity' => 1, 'unit_price' => $fee, 'discount' => 0];
        }
        $label = ($tab->kind === 'tab' ? 'Comanda ' : 'Mesa ').$tab->number;
        $sale = $this->pdv->saveSale($viewer, [
            'tenant_id' => $tenantId, 'store_id' => $tab->store_id, 'cash_register_id' => $register, 'status' => 'completed',
            'title' => $label, 'contact_id' => $in['contact_id'] ?? $tab->contact_id, 'assigned_to' => $tab->waiter_id,
            'discount' => (float) ($in['discount'] ?? 0), 'items' => $items, 'payments' => (array) ($in['payments'] ?? []),
            'notes' => trim($label.($tab->people > 1 ? " · {$tab->people} pessoas" : '').($tab->notes ? ' · '.$tab->notes : '')),
        ]);
        DB::table('pdv_tabs')->where('id', $id)->update(['status' => 'closed', 'service_order_id' => $sale['id'], 'closed_at' => now(), 'updated_at' => now()]);
        DB::table('pdv_tab_items')->where('tab_id', $id)->whereIn('kitchen_status', ['pending', 'preparing', 'ready'])->update(['kitchen_status' => 'delivered', 'updated_at' => now()]);

        return $sale;
    }

    /** Mesa aberta por engano, sem consumo: cancela. Com itens, precisa da permissão de cancelar venda. */
    public function cancel(Viewer $viewer, string $tenantId, string $id): array
    {
        $this->openRow($tenantId, $id);
        $hasItems = DB::table('pdv_tab_items')->where('tab_id', $id)->where('kitchen_status', '!=', 'cancelled')->exists();
        if ($hasItems && ! $this->pdv->permissions($viewer, $tenantId)['can_cancel_sale']) {
            throw new InvalidArgumentException('A mesa tem itens. Só quem pode cancelar vendas cancela a mesa.');
        }
        DB::table('pdv_tabs')->where('id', $id)->update(['status' => 'cancelled', 'closed_at' => now(), 'updated_at' => now()]);

        return $this->get($tenantId, $id);
    }

    /** Itens da conta agrupados por produto e preço da regra do produto (promoção, atacado, leve-pague). */
    private function saleItems(string $tenantId, $lines): array
    {
        $products = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', $lines->pluck('product_id')->filter())->get()->keyBy('id');
        $groups = [];
        foreach ($lines as $l) {
            $key = $l->product_id ? 'p:'.$l->product_id : 'f:'.$l->description.'|'.$l->unit_price;
            $groups[$key] ??= ['product_id' => $l->product_id, 'description' => $l->description, 'quantity' => 0.0, 'unit_price' => (float) $l->unit_price];
            $groups[$key]['quantity'] = round($groups[$key]['quantity'] + (float) $l->quantity, 3);
        }
        $out = [];
        foreach ($groups as $g) {
            $p = $g['product_id'] ? ($products[$g['product_id']] ?? null) : null;
            $rule = $p ? PriceRules::apply($p, $g['quantity']) : null;
            $out[] = [
                'product_id' => $g['product_id'], 'description' => $p->name ?? $g['description'], 'quantity' => $g['quantity'],
                'unit_price' => $rule ? $rule['unit_price'] : $g['unit_price'], 'discount' => $rule ? $rule['discount'] : 0,
            ];
        }

        return $out;
    }

    private function shape(object $t, $items, $names): array
    {
        $active = $items->where('kitchen_status', '!=', 'cancelled');
        $total = round((float) $active->sum(fn ($i) => (float) $i->quantity * (float) $i->unit_price), 2);

        return (array) $t + [
            'waiter_name' => $t->waiter_id ? ($names[$t->waiter_id] ?? null) : null,
            'items' => $items->map(fn ($i) => (array) $i + ['quantity' => (float) $i->quantity, 'unit_price' => (float) $i->unit_price])->values()->all(),
            'total' => $total,
            'ready_count' => $items->where('kitchen_status', 'ready')->count(),
            'pending_count' => $items->whereIn('kitchen_status', ['pending', 'preparing'])->count(),
        ];
    }

    private function row(string $tenantId, string $id): object
    {
        $t = DB::table('pdv_tabs')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $t) {
            throw new InvalidArgumentException('Mesa ou comanda não encontrada.');
        }

        return $t;
    }

    private function openRow(string $tenantId, string $id): object
    {
        $t = $this->row($tenantId, $id);
        if ($t->status !== 'open') {
            throw new InvalidArgumentException('Esta mesa já foi fechada.');
        }

        return $t;
    }

    private function need(Viewer $viewer, string $tenantId): void
    {
        if (! $this->pdv->permissions($viewer, $tenantId)['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para lançar vendas.');
        }
    }
}
