<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Entrada de nota de compra (custo médio), inventário e lista de reposição. */
class StockTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private Viewer $admin;

    private StockService $stock;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Camiseta', 'unit_price' => 30, 'cost_price' => 10,
            'stock_quantity' => 10, 'stock_min' => 5, 'is_active' => true, 'barcode' => '7890000000017']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Op', 'email' => $this->admin->id.'@t.dev', 'password' => 'x']);
        $this->stock = app(StockService::class);
    }

    public function test_entrada_de_nota_soma_estoque_calcula_custo_medio_e_cadastra_produto_novo(): void
    {
        $key = str_repeat('1', 44);
        $entry = $this->stock->purchaseEntry($this->admin, $this->tenant, [
            'supplier_name' => 'Fornecedor X', 'supplier_document' => '12.345.678/0001-90', 'nf_key' => $key, 'nf_number' => '123',
            'items' => [
                ['barcode' => '7890000000017', 'quantity' => 10, 'unit_cost' => 14],
                ['name' => 'Boné', 'barcode' => 'SEM GTIN', 'quantity' => 4, 'unit_cost' => 8.5, 'ncm' => '6505.00.22', 'sale_price' => 25],
            ],
        ]);

        $p = DB::table('products')->find($this->product);
        $this->assertEquals(20, (float) $p->stock_quantity);
        // (10 x 10 + 10 x 14) / 20 = 12
        $this->assertEquals(12.0, (float) $p->cost_price);
        $this->assertSame('Fornecedor X', $p->supplier_name);
        $bone = DB::table('products')->where('tenant_id', $this->tenant)->where('name', 'Boné')->first();
        $this->assertEquals(4, (float) $bone->stock_quantity);
        $this->assertEquals(25, (float) $bone->unit_price);
        $this->assertNull($bone->barcode);
        $this->assertEquals(174, $entry['total']);
        $this->assertSame(2, DB::table('stock_movements')->where('type', 'purchase')->count());
        $this->assertEquals(14, (float) DB::table('stock_movements')->where('product_id', $this->product)->where('type', 'purchase')->value('unit_cost'));
        $this->assertSame('12345678000190', DB::table('stock_entries')->value('supplier_document'));

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('já teve entrada');
        $this->stock->purchaseEntry($this->admin, $this->tenant, ['nf_key' => $key, 'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_cost' => 1]]]);
    }

    public function test_entrada_na_loja_soma_no_saldo_da_loja(): void
    {
        $this->stock->purchaseEntry($this->admin, $this->tenant, ['store_id' => $this->store, 'items' => [['product_id' => $this->product, 'quantity' => 3, 'unit_cost' => 10]]]);
        $this->assertEquals(3, (float) DB::table('store_inventory')->where('store_id', $this->store)->where('product_id', $this->product)->value('quantity'));
        $this->assertEquals(13, (float) DB::table('products')->where('id', $this->product)->value('stock_quantity'));
    }

    public function test_inventario_acerta_saldo_e_guarda_a_diferenca(): void
    {
        $other = Schema::newId();
        DB::table('products')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'Meia', 'cost_price' => 2, 'stock_quantity' => 6, 'is_active' => true]);

        $count = $this->stock->inventoryCount($this->admin, $this->tenant, null, [
            ['product_id' => $this->product, 'counted' => 8],
            ['product_id' => $other, 'counted' => '6'],
        ]);

        $this->assertSame(2, $count['products_counted']);
        $this->assertSame(1, $count['products_changed']);
        $this->assertEquals(-20, $count['difference_value']);
        $this->assertEquals(8, (float) DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertSame(1, DB::table('stock_movements')->where('type', 'inventory')->count());
        $this->assertSame(1, DB::table('stock_counts')->count());
    }

    public function test_inventario_de_outra_empresa_e_recusado(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Outra', 'slug' => 'outra-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->expectException(InvalidArgumentException::class);
        $this->stock->inventoryCount($this->admin, $tenant, null, [['product_id' => $this->product, 'counted' => 1]]);
    }

    public function test_reposicao_lista_abaixo_do_minimo_e_validade_proxima(): void
    {
        DB::table('products')->where('id', $this->product)->update(['stock_quantity' => 3]);
        DB::table('products')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Iogurte', 'stock_quantity' => 2, 'is_active' => true,
            'batch' => 'L1', 'expiry_date' => now()->addDays(5)->toDateString()]);
        DB::table('products')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Consultoria', 'product_type' => 'service',
            'stock_quantity' => 0, 'stock_min' => 1, 'is_active' => true]);

        $r = $this->stock->restockReport($this->tenant);

        $this->assertCount(1, $r['low_stock']);
        $this->assertSame('Camiseta', $r['low_stock'][0]['name']);
        // Volta ao dobro do mínimo: 10 - 3 = 7
        $this->assertEquals(7, $r['low_stock'][0]['suggested_quantity']);
        $this->assertEquals(70, $r['suggested_total']);
        $this->assertCount(1, $r['expiring']);
        $this->assertSame('Iogurte', $r['expiring'][0]['name']);
    }
}
