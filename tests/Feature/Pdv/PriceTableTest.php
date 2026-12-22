<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\PriceTableService;
use App\Services\Pdv\SalesReportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Tabelas de preço por cliente e comissão por produto. */
class PriceTableTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private PdvService $pdv;

    private PriceTableService $tables;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Camisa', 'unit_price' => 10, 'stock_quantity' => 100, 'is_active' => true]);
        $this->pdv = app(PdvService::class);
        $this->tables = app(PriceTableService::class);
    }

    private function person(array $perms = [], string $name = 'Operador'): Viewer
    {
        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $v->id, 'name' => $name, 'email' => $v->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $v->id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        if ($perms) {
            DB::table('pdv_permissions')->insert(['id' => Schema::newId(), 'user_id' => $v->id, 'tenant_id' => $this->tenant] + $perms);
        }

        return $v;
    }

    private function items(): array
    {
        return [['product_id' => $this->product, 'quantity' => 10, 'unit_price' => 10, 'discount' => 0]];
    }

    private function sale(Viewer $v, float $discount, ?string $approval = null): array
    {
        return $this->pdv->saveSale($v, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'items' => $this->items(), 'discount' => $discount,
            'payments' => [['method' => 'pix_manual', 'amount' => 100 - $discount]], 'discount_approval_id' => $approval,
        ]);
    }

    private function contact(string $name = 'Cliente'): string
    {
        $id = Schema::newId();
        DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => $name]);

        return $id;
    }

    private function sell(Viewer $v, ?string $contact, float $price, ?string $product = null): array
    {
        return $this->pdv->saveSale($v, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'contact_id' => $contact,
            'items' => [['product_id' => $product ?? $this->product, 'quantity' => 1, 'unit_price' => $price, 'discount' => 0]],
            'payments' => [['method' => 'pix_manual', 'amount' => $price]],
        ]);
    }

    public function test_cliente_da_tabela_compra_pelo_preco_dela(): void
    {
        $other = Schema::newId();
        DB::table('products')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'Calça', 'unit_price' => 50, 'stock_quantity' => 10, 'is_active' => true]);
        $reseller = $this->contact('Revendedora');
        $t = $this->tables->save($this->tenant, ['name' => 'Revenda', 'adjust_percent' => -10,
            'items' => [['product_id' => $other, 'price' => 40]], 'contact_ids' => [$reseller]]);
        $this->assertSame([1, 1], [count($t['items']), count($t['contacts'])]);
        $this->assertSame([['id' => $t['id'], 'name' => 'Revenda', 'products' => 1, 'contacts' => 1]],
            array_map(fn ($r) => array_intersect_key($r, array_flip(['id', 'name', 'products', 'contacts'])), $this->tables->list($this->tenant)));

        $seller = $this->person(['can_create_sale' => true, 'can_change_price' => false]);
        $this->assertEqualsWithDelta(9.0, (float) $this->sell($seller, $reseller, 9)['total_value'], 0.001); // -10% sobre 10
        $this->assertEqualsWithDelta(40.0, (float) $this->sell($seller, $reseller, 40, $other)['total_value'], 0.001); // preço próprio
        try {
            $this->sell($seller, $this->contact(), 9);
            $this->fail('cliente fora da tabela não pode pagar o preço dela');
        } catch (InvalidArgumentException) {
        }

        // Cliente passa para outra tabela: sai da primeira
        $t2 = $this->tables->save($this->tenant, ['name' => 'Funcionários', 'adjust_percent' => -20, 'contact_ids' => [$reseller]]);
        $this->assertSame($t2['id'], $this->tables->forContact($this->tenant, $reseller)['id']);
        $this->assertSame([], $this->tables->get($this->tenant, $t['id'])['contacts']);
        $this->tables->save($this->tenant, ['id' => $t2['id'], 'name' => 'Funcionários', 'adjust_percent' => -20, 'is_active' => false, 'contact_ids' => [$reseller]]);
        $this->assertNull($this->tables->forContact($this->tenant, $reseller));
    }

    public function test_comissao_do_produto_vale_antes_da_do_vendedor(): void
    {
        $other = Schema::newId();
        DB::table('products')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'Relógio', 'unit_price' => 100, 'stock_quantity' => 10, 'is_active' => true, 'commission_percent' => 10]);
        $seller = $this->person(['can_create_sale' => true, 'can_cancel_sale' => true, 'commission_percent' => 2]);
        $this->sell($seller, null, 10);           // 2% de 10 = 0,20
        $this->sell($seller, null, 100, $other);  // 10% de 100 = 10,00
        $report = app(SalesReportService::class)->sales($this->tenant, now()->toDateString(), now()->toDateString());
        $this->assertEqualsWithDelta(10.20, $report['by_seller'][0]['commission'], 0.001);

        // Devolver um item sem comissão própria não mexe na comissão do produto que ficou
        $mixed = $this->pdv->saveSale($seller, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'discount' => 0, 'contact_id' => $this->contact(),
            'items' => [['product_id' => $this->product, 'quantity' => 10, 'unit_price' => 10, 'discount' => 0], ['product_id' => $other, 'quantity' => 1, 'unit_price' => 100, 'discount' => 0]],
            'payments' => [['method' => 'pix_manual', 'amount' => 200]],
        ]);
        $plain = DB::table('service_order_items')->where('service_order_id', $mixed['id'])->where('product_id', $this->product)->value('id');
        $this->pdv->returnSale($seller, $mixed['id'], [['item_id' => $plain, 'quantity' => 10]], 'store_credit', null, null);
        $report = app(SalesReportService::class)->sales($this->tenant, now()->toDateString(), now()->toDateString());
        $this->assertEqualsWithDelta(20.20, $report['by_seller'][0]['commission'], 0.001); // 10,20 + 10% de 100
    }
}
