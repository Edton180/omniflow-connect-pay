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
                $this->pdv->ownStock($product);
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
                $batch = trim((string) ($i['batch'] ?? '')) !== ''
                    ? ['batch' => (string) $i['batch'], 'expiry_date' => $i['expiry_date'] ?? null, 'manufactured_at' => $i['manufactured_at'] ?? null]
                    : null;
                $this->pdv->moveStock($tenantId, $product->id, $qty, 'purchase', $viewer, null, $storeId, mb_substr($reason, 0, 250), $cost, $batch);
                $lines[] = ['product_id' => $product->id, 'name' => $product->name, 'quantity' => $qty, 'unit_cost' => $cost, 'average_cost' => round($avg, 4)]
                    + ($batch ? ['batch' => mb_substr($batch['batch'], 0, 60), 'expiry_date' => $batch['expiry_date']] : []);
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
                'conference' => ($conf = $this->conference($d['conference'] ?? null, $viewer)) ? json_encode($conf, JSON_UNESCAPED_UNICODE) : null,
            ]);

            return ['id' => $id, 'total' => round($total, 2), 'items' => $lines, 'conference' => $conf];
        });
    }

    /** Últimas entradas de nota da empresa. */
    public function entries(string $tenantId, int $limit = 50): array
    {
        return DB::table('stock_entries')->where('tenant_id', $tenantId)->orderByDesc('created_at')->limit(max(1, min(200, $limit)))->get()
            ->map(fn ($r) => ['items' => json_decode((string) $r->items, true) ?: [], 'conference' => json_decode((string) ($r->conference ?? ''), true)] + (array) $r)->all();
    }

    /**
     * Conferência por bipagem: linhas {product_id?, name, expected, counted}. Guarda só o que
     * importa (até 500 linhas) e conta as divergências (faltou ou sobrou).
     */
    private function conference(mixed $raw, Viewer $viewer): ?array
    {
        if (! is_array($raw) || ! $raw) {
            return null;
        }
        $lines = [];
        foreach (array_slice(array_values($raw), 0, 500) as $l) {
            if (! is_array($l)) {
                continue;
            }
            $expected = round((float) ($l['expected'] ?? 0), 3);
            $counted = round((float) ($l['counted'] ?? 0), 3);
            $lines[] = ['product_id' => ! empty($l['product_id']) ? (string) $l['product_id'] : null, 'name' => mb_substr(trim((string) ($l['name'] ?? '')), 0, 200),
                'code' => mb_substr(trim((string) ($l['code'] ?? '')), 0, 60) ?: null, 'expected' => $expected, 'counted' => $counted];
        }
        if (! $lines) {
            return null;
        }

        return ['by' => $viewer->id ?: null, 'at' => now()->utc()->toIso8601String(),
            'divergences' => count(array_filter($lines, fn ($l) => abs($l['expected'] - $l['counted']) > 0.0005)), 'lines' => $lines];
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
                $this->pdv->ownStock($p);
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
            ->where(fn ($q) => $q->whereNull('product_type')->orWhereNotIn('product_type', ['service', 'kit', 'variable']));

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

        // Produto com lotes cadastrados aparece por lote (com o saldo do lote); os demais pela validade do cadastro
        $batched = DB::table('product_batches')->where('tenant_id', $tenantId)->distinct()->pluck('product_id')->all();
        $expiring = (clone $base)->whereNotNull('expiry_date')->where('expiry_date', '<=', now()->addDays(max(1, $expiryDays))->toDateString())
            ->when($batched, fn ($q) => $q->whereNotIn('id', $batched))
            ->where('stock_quantity', '>', 0)->orderBy('expiry_date')->get(['id', 'name', 'sku', 'batch', 'expiry_date', 'stock_quantity'])
            ->map(fn ($p) => (array) $p + ['expired' => $p->expiry_date < now()->toDateString()])->all();
        foreach (app(BatchService::class)->expiring($tenantId, max(1, $expiryDays)) as $b) {
            $expiring[] = [
                'id' => $b['product_id'], 'name' => $b['name'], 'sku' => $b['sku'], 'batch' => $b['batch'], 'batch_id' => $b['id'],
                'expiry_date' => $b['expiry_date'], 'stock_quantity' => (float) $b['quantity'], 'expired' => $b['days_left'] < 0,
            ];
        }
        usort($expiring, fn ($a, $b) => strcmp((string) $a['expiry_date'], (string) $b['expiry_date']));

        return ['low_stock' => $low, 'expiring' => $expiring, 'suggested_total' => round(array_sum(array_column($low, 'suggested_cost')), 2)];
    }

    /**
     * Devolução de compra: mercadoria que volta para o fornecedor (defeito, avaria,
     * pedido errado). Sai do estoque pelo custo da entrada e fica numerada. Com a
     * entrada de nota informada, não deixa devolver mais do que entrou por ela.
     * A NF-e de devolução (finalidade 4, CFOP 5.202/6.202, referenciando a chave da
     * nota de compra) é emitida no emissor fiscal; os dados dela vão no retorno.
     *
     * @param  array{stock_entry_id?:?string, store_id?:?string, supplier_name?:?string, supplier_document?:?string, reason:string, items:array}  $d
     */
    public function supplierReturn(Viewer $viewer, string $tenantId, array $d): array
    {
        $reason = trim((string) ($d['reason'] ?? ''));
        if (mb_strlen($reason) < 5) {
            throw new InvalidArgumentException('Explique o motivo da devolução (ao menos 5 letras).');
        }
        $entry = null;
        if (! empty($d['stock_entry_id'])) {
            $entry = DB::table('stock_entries')->where('tenant_id', $tenantId)->where('id', $d['stock_entry_id'])->first();
            if (! $entry) {
                throw new InvalidArgumentException('Entrada de nota não encontrada.');
            }
        }
        $storeId = ($d['store_id'] ?? null) ?: ($entry->store_id ?? null);
        if ($storeId) {
            $this->pdv->store($tenantId, $storeId);
        }
        $raw = array_values(array_filter((array) ($d['items'] ?? []), fn ($i) => (float) ($i['quantity'] ?? 0) > 0));
        if (! $raw) {
            throw new InvalidArgumentException('Escolha os itens e as quantidades a devolver.');
        }

        return DB::transaction(function () use ($viewer, $tenantId, $d, $raw, $entry, $storeId, $reason) {
            // O que já entrou e já foi devolvido por esta nota, por produto
            $entered = [];
            $entryCost = [];
            if ($entry) {
                DB::table('stock_entries')->where('id', $entry->id)->lockForUpdate()->first();
                foreach (json_decode((string) $entry->items, true) ?: [] as $l) {
                    $entered[$l['product_id']] = ($entered[$l['product_id']] ?? 0) + (float) $l['quantity'];
                    $entryCost[$l['product_id']] = (float) $l['unit_cost'];
                }
                foreach (DB::table('supplier_returns')->where('stock_entry_id', $entry->id)->pluck('items') as $json) {
                    foreach (json_decode((string) $json, true) ?: [] as $l) {
                        $entered[$l['product_id']] = ($entered[$l['product_id']] ?? 0) - (float) $l['quantity'];
                    }
                }
            }
            $supplier = mb_substr(trim((string) ($d['supplier_name'] ?? '')), 0, 200) ?: ($entry->supplier_name ?? null);
            $number = (int) DB::table('supplier_returns')->where('tenant_id', $tenantId)->lockForUpdate()->max('number') + 1;
            $lines = [];
            $total = 0.0;
            foreach ($raw as $i) {
                $p = DB::table('products')->where('tenant_id', $tenantId)->where('id', (string) ($i['product_id'] ?? ''))->first();
                if (! $p) {
                    throw new InvalidArgumentException('Produto não encontrado.');
                }
                $this->pdv->ownStock($p);
                $qty = round((float) $i['quantity'], 3);
                if ($entry) {
                    $left = round($entered[$p->id] ?? 0, 3);
                    if ($qty > $left + 0.0005) {
                        throw new InvalidArgumentException('"'.$p->name.'": só '.rtrim(rtrim(number_format(max(0, $left), 3, ',', ''), '0'), ',').' pode ser devolvido por esta nota.');
                    }
                }
                $cost = round((float) ($i['unit_cost'] ?? ($entryCost[$p->id] ?? $p->cost_price)), 4);
                $batch = trim((string) ($i['batch'] ?? '')) !== '' ? ['batch' => (string) $i['batch']] : null;
                $this->pdv->moveStock($tenantId, $p->id, -$qty, 'supplier_return', $viewer, null, $storeId,
                    mb_substr('Devolução ao fornecedor Nº '.$number.($supplier ? ' - '.$supplier : ''), 0, 250), $cost, $batch);
                $lines[] = ['product_id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'ncm' => $p->ncm, 'unit' => $p->unit ?? 'UN', 'quantity' => $qty, 'unit_cost' => $cost]
                    + ($batch ? ['batch' => $batch['batch']] : []);
                $total += $qty * $cost;
            }
            $id = Schema::newId();
            DB::table('supplier_returns')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'number' => $number, 'stock_entry_id' => $entry->id ?? null, 'store_id' => $storeId,
                'supplier_name' => $supplier,
                'supplier_document' => preg_replace('/\D/', '', (string) ($d['supplier_document'] ?? '')) ?: ($entry->supplier_document ?? null),
                'nf_key' => $entry->nf_key ?? null, 'nf_number' => $entry->nf_number ?? null,
                'items' => json_encode($lines, JSON_UNESCAPED_UNICODE), 'total' => round($total, 2), 'reason' => mb_substr($reason, 0, 500),
                'created_by' => $viewer->id ?: null, 'created_at' => now()->utc(),
            ]);

            return $this->supplierReturnRow((array) DB::table('supplier_returns')->where('id', $id)->first());
        });
    }

    public function supplierReturns(string $tenantId, int $limit = 50): array
    {
        return DB::table('supplier_returns')->where('tenant_id', $tenantId)->orderByDesc('number')->limit(max(1, min(200, $limit)))->get()
            ->map(fn ($r) => $this->supplierReturnRow((array) $r))->all();
    }

    private function supplierReturnRow(array $r): array
    {
        $r['items'] = is_array($r['items']) ? $r['items'] : (json_decode((string) $r['items'], true) ?: []);
        // Dados para a NF-e de devolução no emissor fiscal
        $r['invoice_hint'] = ['finality' => 4, 'cfop_same_state' => '5202', 'cfop_other_state' => '6202', 'referenced_key' => $r['nf_key'] ?? null];

        return $r;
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
