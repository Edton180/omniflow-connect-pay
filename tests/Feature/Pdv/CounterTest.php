<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\CounterService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Balcão do caixa: pré-venda mandada ao caixa e desconto acima do limite com aprovação do gerente. */
class CounterTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private PdvService $pdv;

    private CounterService $counter;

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
        $this->counter = app(CounterService::class);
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

    public function test_pre_venda_vai_ao_caixa_e_so_um_caixa_pega(): void
    {
        $seller = $this->person(['can_create_sale' => true], 'Vendedora Ana');
        $cashier = $this->person(['can_create_sale' => true]);
        $state = ['items' => $this->items(), 'discount' => 0];
        $p = $this->counter->presaleSend($seller, $this->tenant, ['state' => $state, 'title' => 'Mesa 3', 'total' => 100, 'store_id' => $this->store]);
        $this->assertSame('Vendedora Ana', $p['seller_name']);
        $this->assertCount(1, $this->counter->presales($cashier, $this->tenant, $this->store));

        $taken = $this->counter->presaleTake($cashier, $this->tenant, $p['id']);
        $this->assertSame($state['items'][0]['product_id'], $taken['state']['items'][0]['product_id']);
        // some para os outros caixas, mas fica para quem recebeu até a venda ser gravada (página recarregada)
        $other = $this->person(['can_create_sale' => true]);
        $this->assertCount(0, $this->counter->presales($other, $this->tenant, $this->store));
        $this->assertSame('taken', $this->counter->presales($cashier, $this->tenant, $this->store)[0]['status']);
        $this->counter->presaleTake($cashier, $this->tenant, $p['id']);
        try {
            $this->counter->presaleTake($other, $this->tenant, $p['id']);
            $this->fail('dois caixas pegaram');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('já foi aberta', $e->getMessage());
        }
        $this->pdv->saveSale($cashier, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'items' => $this->items(),
            'payments' => [['method' => 'pix_manual', 'amount' => 100]], 'presale_id' => $p['id']]);
        $this->assertCount(0, $this->counter->presales($cashier, $this->tenant, $this->store));
        $this->expectExceptionThrown(fn () => $this->counter->presaleTake($cashier, $this->tenant, $p['id']));

        // vazia, sem permissão e cancelamento por outro operador são recusados
        $this->expectExceptionThrown(fn () => $this->counter->presaleSend($seller, $this->tenant, ['state' => ['items' => []]]));
        $this->expectExceptionThrown(fn () => $this->counter->presaleSend($this->person(['can_create_sale' => false]), $this->tenant, ['state' => $state]));
        $other = $this->counter->presaleSend($seller, $this->tenant, ['state' => $state]);
        $this->expectExceptionThrown(fn () => $this->counter->presaleCancel($cashier, $this->tenant, $other['id']));
        $this->assertTrue($this->counter->presaleCancel($seller, $this->tenant, $other['id']));
        $this->assertCount(0, $this->counter->presales($seller, $this->tenant, null));
    }

    public function test_desconto_acima_do_limite_com_aprovacao_do_gerente(): void
    {
        $op = $this->person(['can_create_sale' => true, 'can_give_discount' => true, 'max_discount_percent' => 10]);
        $manager = $this->person(['can_create_sale' => true, 'can_give_discount' => true], 'Gerente');
        $this->assertFalse($this->counter->canApprove($op, $this->tenant));
        $this->assertTrue($this->counter->canApprove($manager, $this->tenant));

        $req = $this->counter->discountRequest($op, $this->tenant, ['items' => $this->items(), 'discount' => 20, 'note' => 'cliente antigo']);
        $this->assertSame('pending', $req['status']);
        $this->assertSame(20.0, $req['amount']);
        $this->assertSame(20.0, $req['percent']);
        $this->assertSame([], $this->counter->discountPending($op, $this->tenant));
        $this->assertCount(1, $this->counter->discountPending($manager, $this->tenant));

        // operador não aprova o próprio pedido; pendente ainda não vale na venda
        $this->expectExceptionThrown(fn () => $this->counter->discountDecide($op, $this->tenant, $req['id'], true));
        $this->expectExceptionThrown(fn () => $this->sale($op, 20, $req['id']));

        $ok = $this->counter->discountDecide($manager, $this->tenant, $req['id'], true);
        $this->assertSame('approved', $ok['status']);
        $this->assertSame('Gerente', $ok['decided_name']);
        $this->assertSame('approved', $this->counter->discountApproval($op, $this->tenant, $req['id'])['status']);

        // desconto maior que o aprovado não passa
        $this->expectExceptionThrown(fn () => $this->sale($op, 25, $req['id']));
        $sale = $this->sale($op, 20, $req['id']);
        $this->assertEquals(80, $sale['total_value']);
        $row = DB::table('pdv_discount_approvals')->where('id', $req['id'])->first();
        $this->assertSame('used', $row->status);
        $this->assertSame($sale['id'], $row->used_order_id);

        // vale uma vez só
        $this->expectExceptionThrown(fn () => $this->sale($op, 20, $req['id']));
    }

    public function test_aprovacao_recusada_vencida_ou_de_outro_operador_nao_vale(): void
    {
        $op = $this->person(['can_create_sale' => true, 'can_give_discount' => true, 'max_discount_percent' => 5]);
        $other = $this->person(['can_create_sale' => true, 'can_give_discount' => true, 'max_discount_percent' => 5]);
        $manager = $this->person(['can_create_sale' => true, 'can_give_discount' => true]);

        $no = $this->counter->discountRequest($op, $this->tenant, ['items' => $this->items(), 'discount' => 10]);
        $this->counter->discountDecide($manager, $this->tenant, $no['id'], false);
        $this->expectExceptionThrown(fn () => $this->sale($op, 10, $no['id']));
        // já respondido
        $this->expectExceptionThrown(fn () => $this->counter->discountDecide($manager, $this->tenant, $no['id'], true));

        $yes = $this->counter->discountRequest($op, $this->tenant, ['items' => $this->items(), 'discount' => 10]);
        $this->counter->discountDecide($manager, $this->tenant, $yes['id'], true);
        $this->expectExceptionThrown(fn () => $this->sale($other, 10, $yes['id']));
        $this->expectExceptionThrown(fn () => $this->counter->discountApproval($other, $this->tenant, $yes['id']));

        DB::table('pdv_discount_approvals')->where('id', $yes['id'])->update(['expires_at' => now()->subMinute()]);
        $this->expectExceptionThrown(fn () => $this->sale($op, 10, $yes['id']));

        // pedido novo do mesmo operador substitui o pendente
        $a = $this->counter->discountRequest($op, $this->tenant, ['items' => $this->items(), 'discount' => 10]);
        $this->counter->discountRequest($op, $this->tenant, ['items' => $this->items(), 'discount' => 12]);
        $this->assertSame('replaced', DB::table('pdv_discount_approvals')->where('id', $a['id'])->value('status'));
        // sem desconto não há o que aprovar
        $this->expectExceptionThrown(fn () => $this->counter->discountRequest($op, $this->tenant, ['items' => $this->items(), 'discount' => 0]));
    }

    private function expectExceptionThrown(callable $fn): void
    {
        try {
            $fn();
        } catch (InvalidArgumentException) {
            $this->addToAssertionCount(1);

            return;
        }
        $this->fail('Era para recusar.');
    }
}
