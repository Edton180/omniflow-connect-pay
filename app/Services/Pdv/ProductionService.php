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
 * Produção e formação de preço.
 *
 * - Ficha técnica (product_recipes): os insumos de um produto fabricado. Diferente do kit, o produto
 *   pronto tem estoque próprio: a ordem de produção baixa os insumos e dá entrada nele.
 * - Ordem de produção: planned → done (baixa e entrada numa transação, custo médio ponderado) ou cancelled.
 * - Formação de preço: percentuais padrão da empresa (pdv_settings.pricing) e o reajuste em lote.
 */
class ProductionService
{
    public const PRICING_KEYS = ['freight', 'taxes', 'card_fee', 'commission', 'expenses', 'margin'];

    public function __construct(private readonly PdvService $pdv) {}

    // ---------- Ficha técnica ----------

    public function recipe(string $tenantId, string $productId): array
    {
        $product = $this->product($tenantId, $productId);
        $items = DB::table('product_recipes as r')->join('products as p', 'p.id', '=', 'r.component_id')
            ->where('r.product_id', $product->id)->orderBy('p.name')
            ->get(['r.component_id as product_id', 'p.name', 'p.sku', 'p.unit', 'p.stock_quantity', 'p.cost_price', 'r.quantity'])
            ->map(fn ($r) => (array) $r)->all();

        return ['product_id' => $product->id, 'name' => $product->name, 'items' => $items,
            'cost' => round(array_sum(array_map(fn ($i) => (float) $i['cost_price'] * (float) $i['quantity'], $items)), 4)];
    }

    /** @param  array<int, array{product_id:string, quantity:float|int|string}>  $items */
    public function saveRecipe(string $tenantId, string $productId, array $items): array
    {
        $product = $this->product($tenantId, $productId);
        if (in_array($product->product_type, ['service', 'kit', 'variable'], true)) {
            throw new InvalidArgumentException('Ficha técnica é para produto comum (serviço, kit e produto com variações não são fabricados).');
        }
        $lines = [];
        foreach ($items as $i) {
            $pid = (string) ($i['product_id'] ?? '');
            $qty = round((float) ($i['quantity'] ?? 0), 3);
            if ($pid === '' || $qty <= 0) {
                throw new InvalidArgumentException('Cada insumo precisa de produto e quantidade maior que zero.');
            }
            if ($pid === $product->id) {
                throw new InvalidArgumentException('O produto não pode ser insumo dele mesmo.');
            }
            $lines[$pid] = round(($lines[$pid] ?? 0) + $qty, 3);
        }
        $found = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', array_keys($lines))->get()->keyBy('id');
        foreach (array_keys($lines) as $pid) {
            $c = $found[$pid] ?? null;
            if (! $c) {
                throw new InvalidArgumentException('Insumo não encontrado.');
            }
            if (in_array($c->product_type, ['service', 'kit', 'variable'], true)) {
                throw new InvalidArgumentException('"'.$c->name.'" não pode ser insumo: use um produto simples ou a variação escolhida.');
            }
        }
        DB::transaction(function () use ($tenantId, $product, $lines) {
            DB::table('product_recipes')->where('product_id', $product->id)->delete();
            foreach ($lines as $pid => $qty) {
                DB::table('product_recipes')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'product_id' => $product->id, 'component_id' => $pid, 'quantity' => $qty]);
            }
        });

        return $this->recipe($tenantId, $product->id);
    }

    /** Produtos que têm ficha técnica (os que dá para produzir). */
    public function producible(string $tenantId): array
    {
        return DB::table('products as p')->where('p.tenant_id', $tenantId)
            ->whereExists(fn ($q) => $q->from('product_recipes as r')->whereColumn('r.product_id', 'p.id'))
            ->orderBy('p.name')->get(['p.id', 'p.name', 'p.sku', 'p.stock_quantity', 'p.cost_price', 'p.unit_price'])->map(fn ($r) => (array) $r)->all();
    }

    // ---------- Ordens de produção ----------

    public function orders(string $tenantId, ?string $status = null, ?string $id = null): array
    {
        return DB::table('production_orders as o')->join('products as p', 'p.id', '=', 'o.product_id')
            ->leftJoin('stores as s', 's.id', '=', 'o.store_id')
            ->where('o.tenant_id', $tenantId)->when($status, fn ($q) => $q->where('o.status', $status))
            ->when($id, fn ($q) => $q->where('o.id', $id))
            ->orderByDesc('o.number')->limit(200)
            ->get(['o.*', 'p.name as product_name', 's.name as store_name'])
            ->map(fn ($r) => ['components' => json_decode((string) ($r->components ?? ''), true)] + (array) $r)->all();
    }

    public function create(Viewer $viewer, string $tenantId, array $in): array
    {
        $product = $this->product($tenantId, (string) ($in['product_id'] ?? ''));
        $qty = round((float) ($in['quantity'] ?? 0), 3);
        if ($qty <= 0) {
            throw new InvalidArgumentException('Informe quantas unidades produzir.');
        }
        if (! DB::table('product_recipes')->where('product_id', $product->id)->exists()) {
            throw new InvalidArgumentException('Cadastre a ficha técnica de "'.$product->name.'" antes de produzir.');
        }
        $storeId = ($in['store_id'] ?? null) ?: null;
        if ($storeId) {
            $this->pdv->store($tenantId, $storeId);
        }

        return DB::transaction(function () use ($viewer, $tenantId, $product, $qty, $storeId, $in) {
            $number = (int) DB::table('production_orders')->where('tenant_id', $tenantId)->lockForUpdate()->max('number') + 1;
            $id = Schema::newId();
            DB::table('production_orders')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'number' => $number, 'product_id' => $product->id, 'store_id' => $storeId, 'quantity' => $qty,
                'status' => 'planned', 'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 1000) ?: null, 'created_by' => $viewer->id ?: null,
                'created_at' => now()->utc(), 'updated_at' => now()->utc(),
            ]);

            return $this->order($tenantId, $id);
        });
    }

    /**
     * Conclui a produção: baixa cada insumo (ficha técnica × quantidade) e dá entrada no produto pronto.
     * O custo da unidade é a soma do custo dos insumos; o custo do produto vira a média ponderada.
     */
    public function finish(Viewer $viewer, string $tenantId, string $id): array
    {
        return DB::transaction(function () use ($viewer, $tenantId, $id) {
            $o = DB::table('production_orders')->where('tenant_id', $tenantId)->where('id', $id)->lockForUpdate()->first();
            if (! $o) {
                throw new InvalidArgumentException('Ordem de produção não encontrada.');
            }
            if ($o->status !== 'planned') {
                throw new InvalidArgumentException('Esta ordem já foi concluída ou cancelada.');
            }
            $recipe = $this->recipe($tenantId, $o->product_id)['items'];
            if (! $recipe) {
                throw new InvalidArgumentException('O produto está sem ficha técnica.');
            }
            $qty = (float) $o->quantity;
            $reason = 'Produção nº '.$o->number;
            $used = [];
            $total = 0.0;
            foreach ($recipe as $i) {
                $need = round((float) $i['quantity'] * $qty, 3);
                $cost = (float) $i['cost_price'];
                $this->pdv->moveStock($tenantId, $i['product_id'], -$need, 'production', $viewer, null, $o->store_id, $reason, $cost);
                $used[] = ['product_id' => $i['product_id'], 'name' => $i['name'], 'quantity' => $need, 'unit_cost' => round($cost, 4)];
                $total += $need * $cost;
            }
            $unit = $qty > 0 ? round($total / $qty, 4) : 0.0;
            $p = DB::table('products')->where('id', $o->product_id)->lockForUpdate()->first(['stock_quantity', 'cost_price']);
            $have = max(0.0, (float) $p->stock_quantity);
            $avg = $have + $qty > 0 ? (($have * (float) $p->cost_price) + ($qty * $unit)) / ($have + $qty) : $unit;
            DB::table('products')->where('id', $o->product_id)->update(['cost_price' => round($avg, 4), 'updated_at' => now()->utc()]);
            $this->pdv->moveStock($tenantId, $o->product_id, $qty, 'production', $viewer, null, $o->store_id, $reason, $unit);
            DB::table('production_orders')->where('id', $o->id)->update([
                'status' => 'done', 'components' => json_encode($used, JSON_UNESCAPED_UNICODE), 'unit_cost' => $unit,
                'finished_by' => $viewer->id ?: null, 'finished_at' => now()->utc(), 'updated_at' => now()->utc(),
            ]);

            return $this->order($tenantId, $o->id);
        });
    }

    public function cancel(string $tenantId, string $id): array
    {
        $o = DB::table('production_orders')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $o) {
            throw new InvalidArgumentException('Ordem de produção não encontrada.');
        }
        if ($o->status !== 'planned') {
            throw new InvalidArgumentException('Só a ordem planejada pode ser cancelada.');
        }
        DB::table('production_orders')->where('id', $o->id)->update(['status' => 'cancelled', 'updated_at' => now()->utc()]);

        return $this->order($tenantId, $o->id);
    }

    // ---------- Formação de preço ----------

    /** Percentuais padrão da empresa: frete (sobre o custo), impostos, taxa do cartão, comissão, despesas fixas e margem (sobre o preço). */
    public function pricing(string $tenantId): array
    {
        $raw = json_decode((string) DB::table('pdv_settings')->where('tenant_id', $tenantId)->value('pricing'), true) ?: [];

        return array_combine(self::PRICING_KEYS, array_map(fn ($k) => (float) ($raw[$k] ?? 0), self::PRICING_KEYS));
    }

    public function savePricing(string $tenantId, array $in): array
    {
        $v = [];
        foreach (self::PRICING_KEYS as $k) {
            $v[$k] = round(max(0, min($k === 'freight' ? 1000 : 99, (float) ($in[$k] ?? 0))), 2);
        }
        if ($v['taxes'] + $v['card_fee'] + $v['commission'] + $v['expenses'] + $v['margin'] >= 100) {
            throw new InvalidArgumentException('Impostos, taxas, comissão, despesas e margem somados precisam ficar abaixo de 100%.');
        }
        $json = json_encode($v);
        if (DB::table('pdv_settings')->where('tenant_id', $tenantId)->exists()) {
            DB::table('pdv_settings')->where('tenant_id', $tenantId)->update(['pricing' => $json, 'updated_at' => now()->utc()]);
        } else {
            DB::table('pdv_settings')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'pricing' => $json]);
        }

        return $v;
    }

    /** Preço sugerido: custo com frete dividido por (1 − percentuais sobre o preço). */
    public static function suggestedPrice(float $cost, array $p): float
    {
        $over = ($p['taxes'] ?? 0) + ($p['card_fee'] ?? 0) + ($p['commission'] ?? 0) + ($p['expenses'] ?? 0) + ($p['margin'] ?? 0);
        if ($cost <= 0 || $over >= 100) {
            return 0.0;
        }

        return round($cost * (1 + ($p['freight'] ?? 0) / 100) / (1 - $over / 100), 2);
    }

    /**
     * Reajuste em lote. Filtro por categoria, fornecedor ou lista de ids. Modos: percent (± % sobre o
     * preço atual) ou pricing (recalcula pelo custo e pela formação de preço). round: none | 90 | 99.
     * Com $apply = false só mostra a prévia.
     */
    public function reprice(string $tenantId, array $in, bool $apply): array
    {
        $mode = in_array($in['mode'] ?? '', ['percent', 'pricing'], true) ? $in['mode'] : throw new InvalidArgumentException('Escolha como reajustar.');
        $pct = round((float) ($in['percent'] ?? 0), 2);
        if ($mode === 'percent' && ($pct <= -90 || $pct > 500 || $pct == 0)) {
            throw new InvalidArgumentException('Informe um percentual entre -90% e 500%.');
        }
        $pricing = $mode === 'pricing' ? $this->pricing($tenantId) : [];
        $round = in_array($in['round'] ?? 'none', ['none', '90', '99'], true) ? (string) ($in['round'] ?? 'none') : 'none';
        $rows = DB::table('products')->where('tenant_id', $tenantId)->where('is_active', true)->where(fn ($q) => $q->whereNull('product_type')->orWhere('product_type', '!=', 'variable'))
            ->when(! empty($in['category']), fn ($q) => $q->where('category', (string) $in['category']))
            ->when(! empty($in['supplier']), fn ($q) => $q->where('supplier_name', (string) $in['supplier']))
            ->when(! empty($in['ids']) && is_array($in['ids']), fn ($q) => $q->whereIn('id', $in['ids']))
            ->orderBy('name')->limit(2000)->get(['id', 'name', 'sku', 'category', 'cost_price', 'unit_price']);
        $out = [];
        foreach ($rows as $r) {
            $old = (float) $r->unit_price;
            $new = $mode === 'percent' ? $old * (1 + $pct / 100) : self::suggestedPrice((float) $r->cost_price, $pricing);
            if ($new <= 0) {
                continue;
            }
            $new = match ($round) {
                '90' => max(0.9, floor($new) + 0.9),
                '99' => max(0.99, floor($new) + 0.99),
                default => round($new, 2),
            };
            $new = round($new, 2);
            if (abs($new - $old) < 0.005) {
                continue;
            }
            $out[] = ['id' => $r->id, 'name' => $r->name, 'sku' => $r->sku, 'category' => $r->category, 'cost_price' => (float) $r->cost_price, 'old_price' => $old, 'new_price' => $new];
        }
        if ($apply && $out) {
            DB::transaction(function () use ($out) {
                foreach ($out as $r) {
                    DB::table('products')->where('id', $r['id'])->update(['unit_price' => $r['new_price'], 'updated_at' => now()->utc()]);
                }
            });
        }

        return ['count' => count($out), 'applied' => $apply, 'products' => $out];
    }

    private function order(string $tenantId, string $id): array
    {
        return $this->orders($tenantId, null, $id)[0] ?? throw new InvalidArgumentException('Ordem de produção não encontrada.');
    }

    private function product(string $tenantId, string $id): object
    {
        $p = $id !== '' ? DB::table('products')->where('tenant_id', $tenantId)->where('id', $id)->first() : null;
        if (! $p) {
            throw new InvalidArgumentException('Produto não encontrado.');
        }

        return $p;
    }
}
