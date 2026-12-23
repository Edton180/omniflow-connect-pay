<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\PurchaseOrderService;
use App\Services\Pdv\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Pedido de compra: rascunho, envio, recebimento parcial/total e geração pela reposição. */
class PurchaseOrderTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $product;

    private Viewer $admin;

    private PurchaseOrderService $po;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Camiseta', 'unit_price' => 30, 'cost_price' => 10,
            'stock_quantity' => 2, 'stock_min' => 5, 'is_active' => true, 'supplier_name' => 'Malharia Sul']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        $this->po = app(PurchaseOrderService::class);
    }

    public function test_pedido_numerado_recebe_em_partes_e_da_entrada_no_estoque(): void
    {
        $o = $this->po->save($this->admin, $this->tenant, ['supplier_name' => 'Malharia Sul', 'items' => [['product_id' => $this->product, 'quantity' => 10, 'unit_cost' => 12]]]);
        $this->assertSame(1, (int) $o['number']);
        $this->assertSame('draft', $o['status']);
        $this->assertEquals(120, $o['total']);

        $o = $this->po->send($this->tenant, $o['id']);
        $this->assertSame('sent', $o['status']);
        try {
            $this->po->save($this->admin, $this->tenant, ['id' => $o['id'], 'items' => [['product_id' => $this->product, 'quantity' => 1]]]);
            $this->fail('Pedido enviado não pode ser editado.');
        } catch (InvalidArgumentException) {
        }

        // Conferência por bipagem: esperava 10, bipou 4; a diferença fica guardada na entrada
        $o = $this->po->receive($this->admin, $this->tenant, $o['id'], [['product_id' => $this->product, 'quantity' => 4]],
            ['conference' => [['product_id' => $this->product, 'name' => 'Camiseta', 'code' => '789', 'expected' => 10, 'counted' => 4]]]);
        $this->assertSame('partial', $o['status']);
        $conf = $o['entry']['conference'];
        $this->assertSame(1, $conf['divergences']);
        $this->assertSame(4.0, $conf['lines'][0]['counted']);
        $this->assertSame($this->admin->id, $conf['by']);
        $this->assertSame(1, app(StockService::class)->entries($this->tenant)[0]['conference']['divergences']);
        $this->assertEquals(6, (float) DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        // (2 x 10 + 4 x 12) / 6 = 11,3333
        $this->assertEqualsWithDelta(11.3333, (float) DB::table('products')->where('id', $this->product)->value('cost_price'), 0.001);

        $o = $this->po->receive($this->admin, $this->tenant, $o['id']);
        $this->assertSame('received', $o['status']);
        $this->assertEquals(12, (float) DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertSame(2, DB::table('stock_entries')->where('purchase_order_id', $o['id'])->count());

        $this->expectExceptionMessage('encerrado');
        $this->po->receive($this->admin, $this->tenant, $o['id']);
    }

    public function test_reposicao_gera_um_rascunho_por_fornecedor(): void
    {
        DB::table('products')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Meia', 'cost_price' => 2,
            'stock_quantity' => 0, 'stock_min' => 3, 'is_active' => true]);

        $orders = $this->po->fromRestock($this->admin, $this->tenant);

        $this->assertCount(2, $orders);
        $sul = collect($orders)->firstWhere('supplier_name', 'Malharia Sul');
        $this->assertEquals(8, $sul['items'][0]['quantity']); // dobro do mínimo (10) - saldo (2)
        $this->assertSame([1, 2], collect($orders)->pluck('number')->map(fn ($n) => (int) $n)->sort()->values()->all());
    }

    public function test_cancelado_nao_recebe_e_outra_empresa_nao_ve(): void
    {
        $o = $this->po->save($this->admin, $this->tenant, ['items' => [['product_id' => $this->product, 'quantity' => 1]]]);
        $this->po->cancel($this->tenant, $o['id']);
        $other = Schema::newId();
        DB::table('tenants')->insert(['id' => $other, 'name' => 'Outra', 'slug' => 'outra-'.substr($other, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        try {
            $this->po->get($other, $o['id']);
            $this->fail();
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('não encontrado', $e->getMessage());
        }
        $this->expectExceptionMessage('encerrado');
        $this->po->receive($this->admin, $this->tenant, $o['id']);
    }
}
