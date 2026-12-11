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
 * Estoque além da venda: entrada de nota de compra (com fornecedor e custo médio),
 * inventário por contagem e a lista do que repor. Toda mudança de saldo passa por
 * PdvService::moveStock, então aparece no histórico do produto como as demais.
 */
class StockService
{
    public function __construct(private readonly PdvService $pdv) {}

    /**
     * Entrada de mercadoria comprada. Cada item aponta para um produto existente
     * (product_id) ou cria um novo (create = true). O custo do produto passa a ser
     * o custo médio ponderado entre o saldo que havia e o que entrou.
     *
     * @param  array{store_id?:?string, supplier_document?:?string, supplier_name?:?string, nf_key?:?string, nf_number?:?string, issued_at?:?string, notes?:?string, items:array}  $d
     */
    public function purchaseEntry(Viewer $viewer, string $tenantId, array $d): array
    {
        $storeId = ($d['store_id'] ?? null) ?: null;
        if ($storeId) {
            $this->pdv->store($tenantId, $storeId);
        }
        $key = preg_replace('/\D/', '', (string) ($d['nf_key'] ?? '')) ?: null;
        if ($key !== null && strlen($key) !== 44) {
            throw new InvalidArgumentException('A chave da nota tem 44 números.');
        }
        if ($key && DB::table('stock_entries')->where('tenant_id', $tenantId)->where('nf_key', $key)->exists()) {
            throw new InvalidArgumentException('Esta nota já teve entrada no estoque.');
        }
        $raw = array_values((array) ($d['items'] ?? []));
        if (! $raw) {
            throw new InvalidArgumentException('Inclua ao menos um item na entrada.');
        }
        $supplier = mb_substr(trim((string) ($d['supplier_name'] ?? '')), 0, 200) ?: null;
        $supplierDoc = preg_replace('/\D/', '', (string) ($d['supplier_document'] ?? '')) ?: null;

        return DB::transaction(function () use ($viewer, $tenantId, $d, $raw, $storeId, $key, $supplier, $supplierDoc) {
            $lines = [];
            $total = 0.0;
            foreach ($raw as $i) {
                $qty = round((float) ($i['quantity'] ?? 0), 3);
                $cost = round((float) ($i['unit_cost'] ?? 0), 4);
                if ($qty <= 0 || $cost < 0) {
                    throw new InvalidArgumentException('Cada item precisa de quantidade maior que zero e custo válido.');
                }
                $product = $this->productFor($tenantId, $i, $supplier);
                if (($product->product_type ?? 'product') === 'service') {
                    throw new InvalidArgumentException('"'.$product->name.'" é serviço e não tem estoque.');
                }
                // Custo médio ponderado: saldo negativo ou zerado não pesa no cálculo
                $have = max(0.0, (float) $product->stock_quantity);
                $avg = $have + $qty > 0 ? (($have * (float) $product->cost_price) + ($qty * $cost)) / ($have + $qty) : $cost;
                $update = ['cost_price' => round($avg, 4), 'updated_at' => now()->utc()];
                if ($supplier) {
                    $update['supplier_name'] = $supplier;
                }
                if (! empty($i['supplier_code'])) {
                    $update['supplier_code'] = mb_substr((string) $i['supplier_code'], 0, 60);
                }
                if (! empty($i['sale_price']) && (float) $i['sale_price'] > 0) {
                    $update['unit_price'] = round((float) $i['sale_price'], 2);
                }
                DB::table('products')->where('id', $product->id)->update($update);
                $reason = 'Compra'.($d['nf_number'] ?? null ? ' NF '.$d['nf_number'] : '').($supplier ? ' - '.$supplier : '');
                $this->pdv->moveStock($tenantId, $product->id, $qty, 'purchase', $viewer, null, $storeId, mb_substr($reason, 0, 250), $cost);
                $lines[] = ['product_id' => $product->id, 'name' => $product->name, 'quantity' => $qty, 'unit_cost' => $cost, 'average_cost' => round($avg, 4)];
                $total += $qty * $cost;
            }
            $id = Schema::newId();
            DB::table('stock_entries')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId,
                'supplier_document' => $supplierDoc, 'supplier_name' => $supplier,
                'nf_key' => $key, 'nf_number' => mb_substr((string) ($d['nf_number'] ?? ''), 0, 20) ?: null,
                'issued_at' => ! empty($d['issued_at']) ? Carbon::parse($d['issued_at'])->utc() : null,
                'total' => round($total, 2), 'items' => json_encode($lines, JSON_UNESCAPED_UNICODE),
                'notes' => $d['notes'] ?? null, 'created_by' => $viewer->id ?: null, 'created_at' => now()->utc(),
                'purchase_order_id' => $d['purchase_order_id'] ?? null,
            ]);

            return ['id' => $id, 'total' => round($total, 2), 'items' => $lines];
        });
    }

    /** Últimas entradas de nota da empresa. */
    public function entries(string $tenantId, int $limit = 50): array
    {
        return DB::table('stock_entries')->where('tenant_id', $tenantId)->orderByDesc('created_at')->limit(max(1, min(200, $limit)))->get()
            ->map(fn ($r) => ['items' => json_decode((string) $r->items, true) ?: []] + (array) $r)->all();
    }

    /**
     * Inventário (balanço): para cada produto contado, acerta o saldo para o que
     * foi contado e guarda a diferença. Com loja, compara com o saldo da loja.
     *
     * @param  array<int, array{product_id:string, counted:float|int|string}>  $counts
     */
    public function inventoryCount(Viewer $viewer, string $tenantId, ?string $storeId, array $counts, ?string $notes = null): array
    {
        $storeId = $storeId ?: null;
        if ($storeId) {
            $this->pdv->store($tenantId, $storeId);
        }
        $counts = array_values(array_filter($counts, fn ($c) => isset($c['product_id']) && $c['counted'] !== '' && $c['counted'] !== null));
        if (! $counts) {
            throw new InvalidArgumentException('Informe a contagem de ao menos um produto.');
        }

        return DB::transaction(function () use ($viewer, $tenantId, $storeId, $counts, $notes) {
            $ids = array_column($counts, 'product_id');
            $products = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', $ids)->lockForUpdate()->get()->keyBy('id');
            $lines = [];
            $changed = 0;
            $value = 0.0;
            foreach ($counts as $c) {
                $p = $products[$c['product_id']] ?? null;
                if (! $p) {
                    throw new InvalidArgumentException('Produto não encontrado.');
                }
                $counted = round((float) $c['counted'], 3);
                if ($counted < 0) {
                    throw new InvalidArgumentException('A contagem de "'.$p->name.'" não pode ser negativa.');
                }
                $before = $storeId
                    ? (float) DB::table('store_inventory')->where('store_id', $storeId)->where('product_id', $p->id)->value('quantity')
                    : (float) $p->stock_quantity;
                $diff = round($counted - $before, 3);
                if (abs($diff) > 0.0005) {
                    $this->pdv->moveStock($tenantId, $p->id, $diff, 'inventory', $viewer, null, $storeId, 'Inventário', (float) $p->cost_price);
                    $changed++;
                    $value += $diff * (float) $p->cost_price;
                }
                $lines[] = ['product_id' => $p->id, 'name' => $p->name, 'before' => $before, 'counted' => $counted, 'difference' => $diff];
            }
            $id = Schema::newId();
            DB::table('stock_counts')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId, 'items' => json_encode($lines, JSON_UNESCAPED_UNICODE),
                'products_counted' => count($lines), 'products_changed' => $changed, 'difference_value' => round($value, 2),
                'notes' => $notes, 'created_by' => $viewer->id ?: null, 'created_at' => now()->utc(),
            ]);

            return ['id' => $id, 'products_counted' => count($lines), 'products_changed' => $changed, 'difference_value' => round($value, 2), 'items' => $lines];
        });
    }

    /**
     * O que repor e o que vence: produtos no estoque mínimo ou abaixo dele (com a
     * sugestão de compra para voltar ao dobro do mínimo e quanto vendeu em 30 dias)
     * e produtos com validade nos próximos dias.
     */
    public function restockReport(string $tenantId, int $expiryDays = 30): array
    {
        $since = now()->subDays(30)->utc();
        $sold = DB::table('stock_movements')->where('tenant_id', $tenantId)->where('type', 'sale')->where('created_at', '>=', $since)
            ->groupBy('product_id')->selectRaw('product_id, -SUM(quantity) as qty')->pluck('qty', 'product_id');
        $base = DB::table('products')->where('tenant_id', $tenantId)->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('product_type')->orWhere('product_type', '!=', 'service'));

        $low = (clone $base)->whereColumn('stock_quantity', '<=', 'stock_min')->where(fn ($q) => $q->where('stock_min', '>', 0)->orWhere('stock_quantity', '<', 0))
            ->orderBy('name')->get()->map(function ($p) use ($sold) {
                $min = (float) $p->stock_min;
                $have = (float) $p->stock_quantity;
                $suggest = max(0, ceil(max($min * 2, (float) ($sold[$p->id] ?? 0)) - $have));

                return [
                    'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'stock_quantity' => $have, 'stock_min' => $min,
                    'sold_30d' => (float) ($sold[$p->id] ?? 0), 'suggested_quantity' => $suggest,
                    'cost_price' => (float) $p->cost_price, 'suggested_cost' => round($suggest * (float) $p->cost_price, 2),
                    'supplier_name' => $p->supplier_name ?? null,
                ];
            })->all();

        $expiring = (clone $base)->whereNotNull('expiry_date')->where('expiry_date', '<=', now()->addDays(max(1, $expiryDays))->toDateString())
            ->where('stock_quantity', '>', 0)->orderBy('expiry_date')->get(['id', 'name', 'sku', 'batch', 'expiry_date', 'stock_quantity'])
            ->map(fn ($p) => (array) $p + ['expired' => $p->expiry_date < now()->toDateString()])->all();

        return ['low_stock' => $low, 'expiring' => $expiring, 'suggested_total' => round(array_sum(array_column($low, 'suggested_cost')), 2)];
    }

    /** Produto do item da entrada: o indicado, um achado pelo código de barras/SKU ou um novo. */
    private function productFor(string $tenantId, array $i, ?string $supplier): object
    {
        if (! empty($i['product_id'])) {
            $p = DB::table('products')->where('tenant_id', $tenantId)->where('id', $i['product_id'])->lockForUpdate()->first();
            if (! $p) {
                throw new InvalidArgumentException('Produto não encontrado.');
            }

            return $p;
        }
        $barcode = trim((string) ($i['barcode'] ?? ''));
        if ($barcode !== '' && ! in_array(strtoupper($barcode), ['SEM GTIN', 'SEMGTIN'], true)) {
            $p = DB::table('products')->where('tenant_id', $tenantId)->where(fn ($q) => $q->where('barcode', $barcode)->orWhere('gtin', $barcode))->lockForUpdate()->first();
            if ($p) {
                return $p;
            }
        } else {
            $barcode = '';
        }
        $name = trim((string) ($i['name'] ?? ''));
        if ($name === '') {
            throw new InvalidArgumentException('Escolha o produto de cada item ou informe o nome para cadastrar.');
        }
        $id = Schema::newId();
        $cost = round((float) ($i['unit_cost'] ?? 0), 4);
        DB::table('products')->insert([
            'id' => $id, 'tenant_id' => $tenantId, 'name' => mb_substr($name, 0, 250),
            'sku' => mb_substr((string) ($i['sku'] ?? ''), 0, 60) ?: null,
            'barcode' => $barcode ?: null, 'gtin' => $barcode ?: null,
            'ncm' => preg_replace('/[^\d.]/', '', (string) ($i['ncm'] ?? '')) ?: null,
            'cest' => preg_replace('/[^\d.]/', '', (string) ($i['cest'] ?? '')) ?: null,
            'unit' => mb_substr(strtoupper((string) ($i['unit'] ?? 'UN')), 0, 6) ?: 'UN',
            'unit_price' => round((float) ($i['sale_price'] ?? 0), 2) ?: $cost,
            'cost_price' => $cost, 'stock_quantity' => 0, 'is_active' => true, 'product_type' => 'product',
            'supplier_name' => $supplier, 'supplier_code' => mb_substr((string) ($i['supplier_code'] ?? ''), 0, 60) ?: null,
            'created_at' => now()->utc(), 'updated_at' => now()->utc(),
        ]);

        return DB::table('products')->where('id', $id)->first();
    }
}
