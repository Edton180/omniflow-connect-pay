<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Tabelas de preço do PDV (ex.: "Revenda", "Atacado", "Funcionários"). Cada tabela tem um ajuste em %
 * sobre o preço do produto (negativo = mais barato) e pode ter preço próprio por produto. O cliente
 * ligado a uma tabela compra por ela no caixa; promoção do produto mais barata continua valendo.
 * Ver docs/pdv/tabelas-de-preco.md.
 */
class PriceTableService
{
    public function list(string $tenantId): array
    {
        return DB::table('pdv_price_tables as t')->where('t.tenant_id', $tenantId)
            ->select('t.*')
            ->selectSub(fn ($q) => $q->from('pdv_price_table_items')->whereColumn('table_id', 't.id')->selectRaw('count(*)'), 'products')
            ->selectSub(fn ($q) => $q->from('pdv_price_table_contacts')->whereColumn('table_id', 't.id')->selectRaw('count(*)'), 'contacts')
            ->orderBy('t.name')->get()->map(fn ($t) => $this->row($t) + ['products' => (int) $t->products, 'contacts' => (int) $t->contacts])->all();
    }

    public function get(string $tenantId, string $id): array
    {
        $t = $this->find($tenantId, $id);

        return $this->row($t) + [
            'items' => DB::table('pdv_price_table_items as i')->join('products as p', 'p.id', '=', 'i.product_id')->where('i.table_id', $id)
                ->orderBy('p.name')->get(['i.product_id', 'p.name', 'p.unit_price', 'i.price'])
                ->map(fn ($r) => ['product_id' => $r->product_id, 'name' => $r->name, 'unit_price' => (float) $r->unit_price, 'price' => (float) $r->price])->all(),
            'contacts' => DB::table('pdv_price_table_contacts as c')->join('contacts as k', 'k.id', '=', 'c.contact_id')->where('c.table_id', $id)
                ->orderBy('k.name')->get(['k.id', 'k.name'])->map(fn ($r) => (array) $r)->all(),
        ];
    }

    /** Cria ou altera a tabela com os preços por produto e os clientes dela. */
    public function save(string $tenantId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 120);
        if ($name === '') {
            throw new InvalidArgumentException('Dê um nome à tabela de preço.');
        }
        $adjust = round((float) ($in['adjust_percent'] ?? 0), 2);
        if ($adjust < -90 || $adjust > 500) {
            throw new InvalidArgumentException('O ajuste precisa ficar entre -90% e +500%.');
        }
        $items = [];
        foreach ((array) ($in['items'] ?? []) as $i) {
            $price = round((float) ($i['price'] ?? -1), 2);
            if (! empty($i['product_id']) && $price >= 0) {
                $items[(string) $i['product_id']] = $price;
            }
        }
        $valid = $items ? DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', array_keys($items))->pluck('id')->all() : [];
        if (count($valid) !== count($items)) {
            throw new InvalidArgumentException('Produto não encontrado.');
        }
        $contacts = array_values(array_unique(array_filter(array_map('strval', (array) ($in['contact_ids'] ?? [])))));
        if ($contacts && DB::table('contacts')->where('tenant_id', $tenantId)->whereIn('id', $contacts)->count() !== count($contacts)) {
            throw new InvalidArgumentException('Cliente não encontrado.');
        }

        $id = DB::transaction(function () use ($tenantId, $in, $name, $adjust, $items, $contacts) {
            $fields = ['name' => $name, 'adjust_percent' => $adjust, 'is_active' => (bool) ($in['is_active'] ?? true), 'updated_at' => now()];
            if (! empty($in['id'])) {
                $id = $this->find($tenantId, (string) $in['id'])->id;
                DB::table('pdv_price_tables')->where('id', $id)->update($fields);
            } else {
                $id = Schema::newId();
                DB::table('pdv_price_tables')->insert(['id' => $id, 'tenant_id' => $tenantId, 'created_at' => now()] + $fields);
            }
            DB::table('pdv_price_table_items')->where('table_id', $id)->delete();
            foreach ($items as $pid => $price) {
                DB::table('pdv_price_table_items')->insert(['table_id' => $id, 'product_id' => $pid, 'price' => $price]);
            }
            // Um cliente fica numa tabela só: entrar nesta tira das outras
            DB::table('pdv_price_table_contacts')->where('table_id', $id)->delete();
            DB::table('pdv_price_table_contacts')->whereIn('contact_id', $contacts)->delete();
            foreach ($contacts as $cid) {
                DB::table('pdv_price_table_contacts')->insert(['contact_id' => $cid, 'table_id' => $id]);
            }

            return $id;
        });

        return $this->get($tenantId, $id);
    }

    public function delete(string $tenantId, string $id): bool
    {
        DB::table('pdv_price_tables')->where('id', $this->find($tenantId, $id)->id)->delete();

        return true;
    }

    /**
     * Tabela ativa do cliente, pronta para o caixa: ajuste em % e preços próprios por produto.
     *
     * @return array{id: string, name: string, adjust_percent: float, prices: array<string, float>}|null
     */
    public function forContact(string $tenantId, ?string $contactId): ?array
    {
        if (! $contactId) {
            return null;
        }
        $t = DB::table('pdv_price_table_contacts as c')->join('pdv_price_tables as t', 't.id', '=', 'c.table_id')
            ->where('c.contact_id', $contactId)->where('t.tenant_id', $tenantId)->where('t.is_active', true)->first(['t.id', 't.name', 't.adjust_percent']);

        return $t ? ['id' => $t->id, 'name' => $t->name, 'adjust_percent' => (float) $t->adjust_percent,
            'prices' => DB::table('pdv_price_table_items')->where('table_id', $t->id)->pluck('price', 'product_id')->map(fn ($p) => (float) $p)->all()] : null;
    }

    /** Preço do produto na tabela (mesma conta em src/lib/priceRules.ts). */
    public static function price(?array $table, object $product): ?float
    {
        if (! $table) {
            return null;
        }

        return $table['prices'][$product->id] ?? round((float) $product->unit_price * (1 + $table['adjust_percent'] / 100), 2);
    }

    private function find(string $tenantId, string $id): object
    {
        return DB::table('pdv_price_tables')->where('id', $id)->where('tenant_id', $tenantId)->first()
            ?? throw new InvalidArgumentException('Tabela de preço não encontrada.');
    }

    private function row(object $t): array
    {
        return ['id' => $t->id, 'name' => $t->name, 'adjust_percent' => (float) $t->adjust_percent, 'is_active' => (bool) $t->is_active];
    }
}
