<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Caixa sem internet: a venda guardada no navegador, reenviada, entra uma vez só. */
class OfflineSaleTest extends TestCase
{
    use RefreshDatabase;

    public function test_venda_offline_reenviada_nao_duplica(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'lj-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $store = Schema::newId();
        DB::table('stores')->insert(['id' => $store, 'tenant_id' => $tenant, 'name' => 'Centro', 'is_active' => true]);
        $product = Schema::newId();
        DB::table('products')->insert(['id' => $product, 'tenant_id' => $tenant, 'name' => 'Caderno', 'unit_price' => 20, 'stock_quantity' => 5, 'is_active' => true, 'product_type' => 'product']);
        $viewer = new Viewer;
        $viewer->id = Schema::newId();
        $viewer->tenantIds = [$tenant];
        $viewer->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $viewer->id, 'name' => 'Op', 'email' => 'op@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $viewer->id, 'tenant_id' => $tenant, 'full_name' => 'Op']);
        $pdv = app(PdvService::class);
        $register = $pdv->openRegister($viewer, $tenant, $store, 0)['id'];
        $sale = ['tenant_id' => $tenant, 'store_id' => $store, 'cash_register_id' => $register, 'status' => 'completed', 'offline_id' => 'off-123',
            'items' => [['product_id' => $product, 'quantity' => 1, 'unit_price' => 20]], 'payments' => [['method' => 'cash', 'amount' => 20]]];

        $first = $pdv->saveSale($viewer, $sale);
        $again = $pdv->saveSale($viewer, $sale);
        $this->assertSame($first['id'], $again['id']);
        $this->assertSame(1, DB::table('service_orders')->where('tenant_id', $tenant)->count());
        $this->assertEquals(4, DB::table('products')->where('id', $product)->value('stock_quantity'));
        $this->assertNotSame($first['id'], $pdv->saveSale($viewer, ['offline_id' => 'off-456'] + $sale)['id']);
    }
}
