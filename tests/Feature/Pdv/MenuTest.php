<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\MenuService;
use App\Services\Pdv\TabService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Cardápio digital: link público, pedido do cliente e confirmação do garçom. */
class MenuTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $burger;

    private string $hidden;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Bar do Zé', 'slug' => 'ze-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Salão', 'is_active' => true]);
        $this->burger = Schema::newId();
        $this->hidden = Schema::newId();
        DB::table('products')->insert([
            ['id' => $this->burger, 'tenant_id' => $this->tenant, 'name' => 'Hambúrguer', 'category' => 'Lanches', 'unit_price' => 30, 'stock_quantity' => 0, 'is_active' => true, 'kitchen' => true, 'show_in_menu' => true, 'product_type' => 'service'],
            ['id' => $this->hidden, 'tenant_id' => $this->tenant, 'name' => 'Custo interno', 'category' => null, 'unit_price' => 1, 'stock_quantity' => 0, 'is_active' => true, 'kitchen' => false, 'show_in_menu' => false, 'product_type' => 'service'],
        ]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Op', 'email' => 'op@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Garçom']);
    }

    public function test_cardapio_publico_pedido_e_confirmacao(): void
    {
        $menu = app(MenuService::class);
        $token = str_repeat('a', 32);
        $this->getJson("/api/cardapio/$token")->assertNotFound();

        $token = $menu->save($this->tenant, true)['menu_token'];
        $this->assertSame(32, strlen($token));
        $res = $this->getJson("/api/cardapio/$token?store={$this->store}")->assertOk();
        $this->assertSame(['Hambúrguer'], array_column($res->json('products'), 'name')); // o produto fora do cardápio não aparece
        $this->assertSame('Salão', $res->json('store.name'));

        $this->postJson("/api/cardapio/$token/pedido", ['store' => $this->store, 'table' => '4', 'items' => [['product_id' => $this->hidden, 'quantity' => 1]]])
            ->assertStatus(422);
        $id = $this->postJson("/api/cardapio/$token/pedido", ['store' => $this->store, 'table' => '4', 'name' => 'Ana',
            'items' => [['product_id' => $this->burger, 'quantity' => 2, 'notes' => 'sem cebola']]])->assertOk()->json('id');
        $this->getJson("/api/cardapio/$token/pedido/$id")->assertOk()->assertJson(['status' => 'pending']);

        $pending = $menu->pending($this->tenant, $this->store);
        $this->assertCount(1, $pending);
        $tab = $menu->accept($this->admin, $this->tenant, $id);
        $this->assertSame('4', $tab['number']);
        $this->assertSame(60.0, $tab['total']);
        $this->assertSame('sem cebola', $tab['items'][0]['notes']);
        $this->assertCount(1, app(TabService::class)->kitchen($this->tenant, $this->store));
        $this->getJson("/api/cardapio/$token/pedido/$id")->assertJson(['status' => 'accepted']);
        try {
            $menu->accept($this->admin, $this->tenant, $id);
            $this->fail('confirmou duas vezes');
        } catch (InvalidArgumentException) {
        }

        // segundo pedido da mesma mesa entra na mesa que já está aberta
        $id2 = $menu->publicOrder($token, $this->store, '4', null, [['product_id' => $this->burger, 'quantity' => 1]], null)['id'];
        $this->assertSame($tab['id'], $menu->accept($this->admin, $this->tenant, $id2)['id']);

        // novo código: o QR antigo para de funcionar; cardápio desligado também
        $new = $menu->save($this->tenant, true, true)['menu_token'];
        $this->getJson("/api/cardapio/$token")->assertNotFound();
        $menu->save($this->tenant, false);
        $this->getJson("/api/cardapio/$new")->assertNotFound();
    }
}
