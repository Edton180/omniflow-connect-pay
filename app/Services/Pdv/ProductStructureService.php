<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * Kit (produto formado por outros, que na venda baixa os componentes) e produto
 * com variações (um "pai" com filhos por tamanho, cor etc.; cada filho é um produto
 * com SKU, código de barras, preço e estoque próprios).
 */
class ProductStructureService
{
    private const MAX_COMBINATIONS = 100;

    /** Composição do kit, com quantos kits dá para montar com o estoque dos componentes. */
    public function kit(string $tenantId, string $kitId): array
    {
        $kit = $this->product($tenantId, $kitId);
        $components = DB::table('product_components as c')->join('products as p', 'p.id', '=', 'c.component_id')
            ->where('c.kit_id', $kit->id)->orderBy('p.name')
            ->get(['c.component_id as product_id', 'p.name', 'p.sku', 'p.product_type', 'p.stock_quantity', 'p.cost_price', 'p.unit_price', 'c.quantity'])
            ->map(fn ($r) => (array) $r)->all();

        return [
            'kit_id' => $kit->id,
            'is_kit' => ($kit->product_type ?? '') === 'kit',
            'components' => $components,
            'available' => $this->availableKits($components),
            'cost' => round(array_sum(array_map(fn ($c) => (float) $c['cost_price'] * (float) $c['quantity'], $components)), 4),
            'components_price' => round(array_sum(array_map(fn ($c) => (float) $c['unit_price'] * (float) $c['quantity'], $components)), 2),
        ];
    }

    /**
     * Grava a composição. Lista vazia desfaz o kit (volta a ser produto comum, com estoque zero).
     *
     * @param  array<int, array{product_id:string, quantity:float|int|string}>  $items
     */
    public function saveKit(string $tenantId, string $kitId, array $items): array
    {
        $kit = $this->product($tenantId, $kitId);
        if (in_array($kit->product_type, ['service', 'variable'], true)) {
            throw new InvalidArgumentException('Serviço e produto com variações não podem virar kit.');
        }
        $lines = [];
        foreach ($items as $i) {
            $pid = (string) ($i['product_id'] ?? '');
            $qty = round((float) ($i['quantity'] ?? 0), 3);
            if ($pid === '' || $qty <= 0) {
                throw new InvalidArgumentException('Cada componente precisa de produto e quantidade maior que zero.');
            }
            if ($pid === $kit->id) {
                throw new InvalidArgumentException('O kit não pode ser componente dele mesmo.');
            }
            $lines[$pid] = round(($lines[$pid] ?? 0) + $qty, 3);
        }
        $found = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', array_keys($lines))->get()->keyBy('id');
        foreach (array_keys($lines) as $pid) {
            $c = $found[$pid] ?? null;
            if (! $c) {
                throw new InvalidArgumentException('Componente não encontrado.');
            }
            if (in_array($c->product_type, ['kit', 'variable'], true)) {
                throw new InvalidArgumentException('"'.$c->name.'" não pode ser componente: use um produto simples ou a variação escolhida.');
            }
        }
        if ($lines && ($kit->product_type ?? 'product') !== 'kit' && abs((float) $kit->stock_quantity) > 0.0005) {
            throw new InvalidArgumentException('Zere o estoque de "'.$kit->name.'" antes de transformá-lo em kit: o estoque do kit passa a ser o dos componentes.');
        }

        DB::transaction(function () use ($tenantId, $kit, $lines) {
            DB::table('product_components')->where('kit_id', $kit->id)->delete();
            foreach ($lines as $pid => $qty) {
                DB::table('product_components')->insert([
                    'id' => Schema::newId(), 'tenant_id' => $tenantId, 'kit_id' => $kit->id, 'component_id' => $pid, 'quantity' => $qty,
                ]);
            }
            DB::table('products')->where('id', $kit->id)->update([
                'product_type' => $lines ? 'kit' : 'product', 'stock_quantity' => 0, 'updated_at' => now()->utc(),
            ]);
        });

        return $this->kit($tenantId, $kit->id);
    }

    /** Quantos de cada kit dá para montar hoje. */
    public function kitsAvailability(string $tenantId): array
    {
        $rows = DB::table('product_components as c')->join('products as p', 'p.id', '=', 'c.component_id')
            ->where('c.tenant_id', $tenantId)->get(['c.kit_id', 'c.quantity', 'p.stock_quantity', 'p.product_type']);
        $out = [];
        foreach ($rows->groupBy('kit_id') as $kitId => $components) {
            $out[$kitId] = $this->availableKits($components->map(fn ($r) => (array) $r)->all());
        }

        return $out;
    }

    /** Variações do produto pai. */
    public function variations(string $tenantId, string $parentId): array
    {
        $parent = $this->product($tenantId, $parentId);

        return [
            'parent_id' => $parent->id,
            'options' => $this->json($parent->variation_options ?? null),
            'children' => DB::table('products')->where('tenant_id', $tenantId)->where('parent_id', $parent->id)->orderBy('name')->get()
                ->map(fn ($r) => ['variation' => $this->json($r->variation)] + (array) $r)->all(),
        ];
    }

    /**
     * Cria as variações que faltam a partir das opções (ex.: Tamanho P, M, G × Cor Azul, Preto).
     * Cada combinação nova vira um produto filho que copia os dados do pai; as que já existem ficam como estão.
     *
     * @param  array<string, array<int, string>>  $options
     */
    public function generateVariations(string $tenantId, string $parentId, array $options): array
    {
        $parent = $this->product($tenantId, $parentId);
        if ($parent->parent_id) {
            throw new InvalidArgumentException('Esta já é uma variação. Crie as variações no produto principal.');
        }
        if (in_array($parent->product_type, ['service', 'kit'], true)) {
            throw new InvalidArgumentException('Serviço e kit não têm variações.');
        }
        $clean = [];
        foreach ($options as $attr => $values) {
            $attr = mb_substr(trim((string) $attr), 0, 30);
            $vals = array_values(array_unique(array_filter(array_map(fn ($v) => mb_substr(trim((string) $v), 0, 30), (array) $values), fn ($v) => $v !== '')));
            if ($attr !== '' && $vals) {
                $clean[$attr] = $vals;
            }
        }
        if (! $clean || count($clean) > 3) {
            throw new InvalidArgumentException('Informe de 1 a 3 características (ex.: Tamanho e Cor), cada uma com seus valores.');
        }
        $combos = [[]];
        foreach ($clean as $attr => $vals) {
            $next = [];
            foreach ($combos as $c) {
                foreach ($vals as $v) {
                    $next[] = $c + [$attr => $v];
                }
            }
            $combos = $next;
        }
        if (count($combos) > self::MAX_COMBINATIONS) {
            throw new InvalidArgumentException('São '.count($combos).' combinações; o limite é '.self::MAX_COMBINATIONS.'.');
        }
        if (($parent->product_type ?? 'product') !== 'variable' && abs((float) $parent->stock_quantity) > 0.0005) {
            throw new InvalidArgumentException('Zere o estoque de "'.$parent->name.'" antes de criar variações: cada variação terá o seu.');
        }

        $existing = DB::table('products')->where('tenant_id', $tenantId)->where('parent_id', $parent->id)->get()
            ->map(fn ($r) => $this->key($this->json($r->variation)))->all();
        $created = 0;
        DB::transaction(function () use ($tenantId, $parent, $clean, $combos, $existing, &$created) {
            $merged = $this->json($parent->variation_options ?? null);
            foreach ($clean as $attr => $vals) {
                $merged[$attr] = array_values(array_unique(array_merge($merged[$attr] ?? [], $vals)));
            }
            DB::table('products')->where('id', $parent->id)->update([
                'product_type' => 'variable', 'variation_options' => json_encode($merged, JSON_UNESCAPED_UNICODE), 'updated_at' => now()->utc(),
            ]);
            $copy = array_intersect_key((array) $parent, array_flip([
                'description', 'category', 'unit_price', 'cost_price', 'image_url', 'ncm', 'cfop', 'cst', 'cest', 'origin',
                'margin', 'supplier_name', 'unit', 'cclass_trib', 'nbs', 'stock_min', 'stock_location',
            ]));
            foreach ($combos as $combo) {
                if (in_array($this->key($combo), $existing, true)) {
                    continue;
                }
                $label = implode(' / ', array_values($combo));
                DB::table('products')->insert($copy + [
                    'id' => Schema::newId(), 'tenant_id' => $tenantId, 'parent_id' => $parent->id,
                    'name' => mb_substr($parent->name.' - '.$label, 0, 250),
                    'sku' => $parent->sku ? mb_substr($parent->sku.'-'.Str::upper(Str::slug(implode('-', $combo))), 0, 60) : null,
                    'variation' => json_encode($combo, JSON_UNESCAPED_UNICODE),
                    'product_type' => 'product', 'stock_quantity' => 0, 'is_active' => true,
                    'created_at' => now()->utc(), 'updated_at' => now()->utc(),
                ]);
                $created++;
            }
        });

        return ['created' => $created] + $this->variations($tenantId, $parent->id);
    }

    private function availableKits(array $components): ?float
    {
        $min = null;
        foreach ($components as $c) {
            if (($c['product_type'] ?? 'product') === 'service' || (float) $c['quantity'] <= 0) {
                continue;
            }
            $n = floor(max(0.0, (float) $c['stock_quantity']) / (float) $c['quantity']);
            $min = $min === null ? $n : min($min, $n);
        }

        return $min;
    }

    private function product(string $tenantId, string $id): object
    {
        $p = DB::table('products')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $p) {
            throw new InvalidArgumentException('Produto não encontrado.');
        }

        return $p;
    }

    private function key(array $combo): string
    {
        ksort($combo);

        return mb_strtolower(json_encode($combo, JSON_UNESCAPED_UNICODE));
    }

    private function json(mixed $v): array
    {
        return is_array($v) ? $v : (json_decode((string) $v, true) ?: []);
    }
}
