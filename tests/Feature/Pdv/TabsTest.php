<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\LoyaltyService;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\TabService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Mesas e comandas: abrir, lançar, cozinha, trocar/juntar mesa e fechar a conta como venda. */
class TabsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $burger;

    private string $soda;

    private Viewer $admin;

    private TabService $tabs;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Bar', 'slug' => 'bar-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Salão', 'is_active' => true]);
        $this->burger = Schema::newId();
        $this->soda = Schema::newId();
        DB::table('products')->insert([
            ['id' => $this->burger, 'tenant_id' => $this->tenant, 'name' => 'Hambúrguer', 'unit_price' => 30, 'stock_quantity' => 0, 'is_active' => true, 'kitchen' => true, 'product_type' => 'service', 'take_qty' => null, 'pay_qty' => null],
            ['id' => $this->soda, 'tenant_id' => $this->tenant, 'name' => 'Refrigerante', 'unit_price' => 6, 'stock_quantity' => 50, 'is_active' => true, 'kitchen' => false, 'product_type' => 'product', 'take_qty' => 3, 'pay_qty' => 2],
        ]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Op', 'email' => 'op@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Garçom']);
        $this->tabs = app(TabService::class);
    }

    private function open(string $number = '5'): array
    {
        return $this->tabs->open($this->admin, $this->tenant, ['store_id' => $this->store, 'number' => $number, 'people' => 2, 'waiter_id' => $this->admin->id]);
    }

    public function test_mesa_cozinha_e_fechamento_com_taxa_de_servico(): void
    {
        $tab = $this->open();
        try {
            $this->open();
            $this->fail('mesa 5 já aberta');
        } catch (InvalidArgumentException) {
        }
        $tab = $this->tabs->addItems($this->admin, $this->tenant, $tab['id'], [
            ['product_id' => $this->burger, 'quantity' => 2, 'notes' => 'sem cebola'],
            ['product_id' => $this->soda, 'quantity' => 3],
        ]);
        $this->assertSame(78.0, $tab['total']);
        $kitchen = $this->tabs->kitchen($this->tenant, $this->store);
        $this->assertCount(1, $kitchen); // o refrigerante não vai para a cozinha
        $this->assertSame(['Hambúrguer', 'sem cebola', '5'], [$kitchen[0]['description'], $kitchen[0]['notes'], $kitchen[0]['number']]);
        $tab = $this->tabs->setItemStatus($this->admin, $this->tenant, $kitchen[0]['id'], 'ready');
        $this->assertSame(1, $tab['ready_count']);
        $this->assertSame(72.0, $tab['bill_subtotal']); // leve 3 pague 2 do refrigerante já aplicado

        // sem caixa aberto não fecha
        try {
            $this->tabs->close($this->admin, $this->tenant, $tab['id'], []);
            $this->fail('sem caixa');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('Abra o caixa', $e->getMessage());
        }
        app(PdvService::class)->openRegister($this->admin, $this->tenant, $this->store, 0);
        app(LoyaltyService::class)->save($this->tenant, ['service_fee_percent' => 10]);
        // 60 + 18 - 6 (leve 3 pague 2) = 72; taxa 7,20
        $sale = $this->tabs->close($this->admin, $this->tenant, $tab['id'], ['service_fee' => true, 'payments' => [['method' => 'pix_manual', 'amount' => 79.2]]]);
        $this->assertEquals(79.2, $sale['total_value']);
        $this->assertSame('Mesa 5', $sale['title']);
        $this->assertSame($this->admin->id, $sale['assigned_to']);
        $this->assertCount(3, $sale['items']);
        $this->assertEquals(47, DB::table('products')->where('id', $this->soda)->value('stock_quantity'));
        $this->assertSame('closed', DB::table('pdv_tabs')->where('id', $tab['id'])->value('status'));
        $this->assertSame([], $this->tabs->kitchen($this->tenant, $this->store));
        try {
            $this->tabs->close($this->admin, $this->tenant, $tab['id'], ['payments' => [['method' => 'pix_manual', 'amount' => 72]]]);
            $this->fail('fechou a mesma conta duas vezes');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('já foi fechada', $e->getMessage());
        }
        $this->assertSame(1, DB::table('service_orders')->where('tenant_id', $this->tenant)->count());
        $this->open(); // a mesa 5 está livre de novo
    }

    public function test_trocar_e_juntar_mesas(): void
    {
        $a = $this->open('1');
        $this->tabs->addItems($this->admin, $this->tenant, $a['id'], [['product_id' => $this->soda, 'quantity' => 1]]);
        $moved = $this->tabs->transfer($this->admin, $this->tenant, $a['id'], 'table', '7');
        $this->assertSame(['7', $a['id']], [$moved['number'], $moved['id']]);

        $b = $this->open('8');
        $this->tabs->addItems($this->admin, $this->tenant, $b['id'], [['product_id' => $this->soda, 'quantity' => 2]]);
        $joined = $this->tabs->transfer($this->admin, $this->tenant, $b['id'], 'table', '7');
        $this->assertSame($a['id'], $joined['id']);
        $this->assertCount(2, $joined['items']);
        $this->assertSame(4, (int) $joined['people']);
        $this->assertSame('cancelled', DB::table('pdv_tabs')->where('id', $b['id'])->value('status'));
    }

    public function test_cancelar_item_precisa_de_permissao(): void
    {
        $op = new Viewer;
        $op->id = Schema::newId();
        $op->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $op->id, 'name' => 'G', 'email' => 'g@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $op->id, 'tenant_id' => $this->tenant, 'full_name' => 'Garçom 2']);
        DB::table('pdv_permissions')->insert(['id' => Schema::newId(), 'user_id' => $op->id, 'tenant_id' => $this->tenant, 'can_create_sale' => true, 'can_cancel_sale' => false]);
        $tab = $this->tabs->open($op, $this->tenant, ['store_id' => $this->store, 'number' => '3']);
        $tab = $this->tabs->addItems($op, $this->tenant, $tab['id'], [['product_id' => $this->burger, 'quantity' => 1]]);
        $this->tabs->setItemStatus($op, $this->tenant, $tab['items'][0]['id'], 'preparing');
        $this->expectException(InvalidArgumentException::class);
        $this->tabs->setItemStatus($op, $this->tenant, $tab['items'][0]['id'], 'cancelled');
    }
}
