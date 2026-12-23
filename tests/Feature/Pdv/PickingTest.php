<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\PickingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Separação de pedidos: fila, bipagem, concluir com ou sem falta e desfazer. */
class PickingTest extends TestCase
{
    use RefreshDatabase;

    public function test_fila_bipagem_e_conclusao(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $shirt = Schema::newId();
        $service = Schema::newId();
        DB::table('products')->insert([
            ['id' => $shirt, 'tenant_id' => $tenant, 'name' => 'Camiseta', 'unit_price' => 30, 'barcode' => '789', 'product_type' => 'product', 'is_active' => true],
            ['id' => $service, 'tenant_id' => $tenant, 'name' => 'Ajuste', 'unit_price' => 10, 'barcode' => null, 'product_type' => 'service', 'is_active' => true],
        ]);
        $order = Schema::newId();
        DB::table('service_orders')->insert(['id' => $order, 'tenant_id' => $tenant, 'title' => 'Venda', 'order_number' => 5, 'status' => 'completed', 'total_value' => 70]);
        $item = Schema::newId();
        DB::table('service_order_items')->insert([
            ['id' => $item, 'service_order_id' => $order, 'product_id' => $shirt, 'description' => 'Camiseta', 'quantity' => 2, 'unit_price' => 30, 'total' => 60],
            ['id' => Schema::newId(), 'service_order_id' => $order, 'product_id' => $service, 'description' => 'Ajuste', 'quantity' => 1, 'unit_price' => 10, 'total' => 10],
        ]);
        $viewer = new Viewer(Schema::newId());
        $viewer->tenantIds = [$tenant];
        $p = app(PickingService::class);

        $o = $p->request($tenant, $order);
        $this->assertSame('pending', $o['picking_status']);
        $this->assertCount(1, $o['items'], 'serviço não se separa');
        $this->assertSame('789', $o['items'][0]['barcode']);
        $this->assertCount(1, $p->list($tenant));

        $this->assertSame('picking', $p->start($viewer, $tenant, $order)['picking_status']);
        try {
            $p->finish($viewer, $tenant, $order, [$item => 1]);
            $this->fail('não conclui com item faltando');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('Falta 1 item', $e->getMessage());
        }
        $o = $p->finish($viewer, $tenant, $order, [$item => 1], partial: true);
        $this->assertSame('done', $o['picking_status']);
        $this->assertSame(1, $o['picking']['missing']);
        $this->assertSame($viewer->id, $o['picked_by']);
        $this->assertCount(0, $p->list($tenant));
        $this->assertCount(1, $p->list($tenant, null, true));

        $this->assertNull($p->cancel($tenant, $order)['picking_status']);
        $p->request($tenant, $order);
        $this->assertSame('done', $p->finish($viewer, $tenant, $order, [$item => 2])['picking_status']);

        // Venda cancelada na fila sai dela e não pode ser concluída.
        $p->request($tenant, $order);
        DB::table('service_orders')->where('id', $order)->update(['status' => 'cancelled']);
        $this->assertCount(0, $p->list($tenant));
        $this->expectException(InvalidArgumentException::class);
        $p->finish($viewer, $tenant, $order, [$item => 2]);
    }
}
