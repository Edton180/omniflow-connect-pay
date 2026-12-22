<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\ConsignmentService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Consignado: sai do estoque, acerto no caixa baixa só o vendido, "tudo voltou" devolve tudo. */
class ConsignmentTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $shirt;

    private string $dress;

    private string $contact;

    private Viewer $seller;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        [$this->shirt, $this->dress] = [Schema::newId(), Schema::newId()];
        DB::table('products')->insert([
            ['id' => $this->shirt, 'tenant_id' => $this->tenant, 'name' => 'Camisa', 'unit_price' => 10, 'stock_quantity' => 20, 'is_active' => true],
            ['id' => $this->dress, 'tenant_id' => $this->tenant, 'name' => 'Vestido', 'unit_price' => 50, 'stock_quantity' => 5, 'is_active' => true],
        ]);
        $this->contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $this->contact, 'tenant_id' => $this->tenant, 'name' => 'Revendedora Bia', 'phone' => '5511999990000', 'created_at' => now(), 'updated_at' => now()]);
        $this->seller = new Viewer;
        $this->seller->id = Schema::newId();
        $this->seller->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $this->seller->id, 'name' => 'Ana', 'email' => $this->seller->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->seller->id, 'tenant_id' => $this->tenant, 'full_name' => 'Ana']);
        DB::table('pdv_permissions')->insert(['id' => Schema::newId(), 'user_id' => $this->seller->id, 'tenant_id' => $this->tenant, 'can_create_sale' => true]);
    }

    private function stock(string $id): float
    {
        return (float) DB::table('products')->where('id', $id)->value('stock_quantity');
    }

    private function send(): array
    {
        return app(ConsignmentService::class)->create($this->seller, $this->tenant, ['contact_id' => $this->contact, 'store_id' => $this->store, 'due_date' => now()->addDays(15)->toDateString(),
            'items' => [['product_id' => $this->shirt, 'quantity' => 10, 'unit_price' => 99], ['product_id' => $this->dress, 'quantity' => 2]]]);
    }

    public function test_acerto_no_caixa_baixa_so_o_vendido(): void
    {
        $c = $this->send();
        $this->assertSame([1, 'open', 200.0], [$c['number'], $c['status'], $c['total']]); // sem permissão, vale o preço do cadastro
        $this->assertSame([10.0, 3.0], [$this->stock($this->shirt), $this->stock($this->dress)]);

        // Voltaram 6 camisas e 1 vestido: a venda leva 4 camisas e 1 vestido
        $sale = app(PdvService::class)->saveSale($this->seller, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'contact_id' => $this->contact, 'consignment_id' => $c['id'],
            'items' => [['product_id' => $this->shirt, 'quantity' => 4, 'unit_price' => 10], ['product_id' => $this->dress, 'quantity' => 1, 'unit_price' => 50]],
            'discount' => 0, 'payments' => [['method' => 'pix_manual', 'amount' => 90]]]);
        $this->assertSame([16.0, 4.0], [$this->stock($this->shirt), $this->stock($this->dress)]);
        $got = app(ConsignmentService::class)->get($this->tenant, $c['id']);
        $this->assertSame(['settled', $sale['id'], 90.0], [$got['status'], $got['order_id'], $got['sold_total']]);
        $this->assertEquals([4, 1], array_column($got['items'], 'sold'));

        // Não acerta duas vezes
        $this->expectException(InvalidArgumentException::class);
        app(PdvService::class)->saveSale($this->seller, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'consignment_id' => $c['id'],
            'items' => [['product_id' => $this->shirt, 'quantity' => 1, 'unit_price' => 10]], 'discount' => 0, 'payments' => [['method' => 'pix_manual', 'amount' => 10]]]);
    }

    public function test_tudo_voltou_e_atrasado(): void
    {
        $c = $this->send();
        DB::table('pdv_consignments')->where('id', $c['id'])->update(['due_date' => now()->subDay()->toDateString()]);
        $svc = app(ConsignmentService::class);
        $this->assertSame([$c['id']], array_column($svc->list($this->tenant, 'late', null), 'id'));
        $this->assertSame('returned', $svc->close($this->seller, $this->tenant, $c['id'])['status']);
        $this->assertSame([20.0, 5.0], [$this->stock($this->shirt), $this->stock($this->dress)]);
        $this->expectExceptionMessage('já foi acertado');
        $svc->close($this->seller, $this->tenant, $c['id']);
    }

    public function test_pede_cliente_e_produto_do_cadastro(): void
    {
        $svc = app(ConsignmentService::class);
        try {
            $svc->create($this->seller, $this->tenant, ['items' => [['product_id' => $this->shirt, 'quantity' => 1]]]);
            $this->fail('sem cliente');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('cliente', $e->getMessage());
        }
        $this->expectExceptionMessage('só produtos do cadastro');
        $svc->create($this->seller, $this->tenant, ['contact_id' => $this->contact, 'items' => [['description' => 'Avulso', 'quantity' => 1]]]);
    }

    public function test_acerto_pede_mesmo_cliente_e_loja(): void
    {
        $c = $this->send();
        $other = Schema::newId();
        DB::table('contacts')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'Outra', 'created_at' => now(), 'updated_at' => now()]);
        $sale = fn (array $extra) => app(PdvService::class)->saveSale($this->seller, $extra + ['tenant_id' => $this->tenant, 'consignment_id' => $c['id'],
            'items' => [['product_id' => $this->shirt, 'quantity' => 1, 'unit_price' => 10]], 'discount' => 0, 'payments' => [['method' => 'pix_manual', 'amount' => 10]]]);
        foreach ([['contact_id' => $other, 'store_id' => $this->store, 'msg' => 'Revendedora Bia'], ['contact_id' => $this->contact, 'store_id' => null, 'msg' => 'mesma loja']] as $try) {
            try {
                $sale(['contact_id' => $try['contact_id'], 'store_id' => $try['store_id']]);
                $this->fail('acerto com cliente ou loja diferente');
            } catch (InvalidArgumentException $e) {
                $this->assertStringContainsString($try['msg'], $e->getMessage());
            }
        }
        $this->assertSame('open', DB::table('pdv_consignments')->where('id', $c['id'])->value('status'));
    }

    public function test_volta_repoe_os_lotes(): void
    {
        [$old, $new] = [Schema::newId(), Schema::newId()];
        DB::table('product_batches')->insert([
            ['id' => $old, 'tenant_id' => $this->tenant, 'product_id' => $this->dress, 'batch' => 'A', 'expiry_date' => now()->addMonth()->toDateString(), 'quantity' => 1],
            ['id' => $new, 'tenant_id' => $this->tenant, 'product_id' => $this->dress, 'batch' => 'B', 'expiry_date' => now()->addYear()->toDateString(), 'quantity' => 4],
        ]);
        $c = $this->send(); // 2 vestidos: 1 do lote A (vence antes) e 1 do B
        $lots = fn () => DB::table('product_batches')->whereIn('id', [$old, $new])->orderBy('batch')->pluck('quantity')->map(fn ($q) => (float) $q)->all();
        $this->assertSame([0.0, 3.0], $lots());
        app(ConsignmentService::class)->close($this->seller, $this->tenant, $c['id']);
        $this->assertSame([1.0, 4.0], $lots());
    }
}
