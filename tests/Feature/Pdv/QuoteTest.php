<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\QuoteService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Orçamentos: número, versões, situações e conversão em venda no caixa. */
class QuoteTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private PdvService $pdv;

    private QuoteService $quotes;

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
        $this->quotes = app(QuoteService::class);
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

    public function test_orcamento_tem_versoes_e_vira_venda(): void
    {
        $seller = $this->person(['can_create_sale' => true], 'Vendedora Ana');
        $state = ['items' => $this->items(), 'discount' => 0];
        $q1 = $this->quotes->save($seller, $this->tenant, ['state' => $state, 'title' => 'Uniformes', 'total' => 100, 'valid_days' => 10]);
        $this->assertSame([1, 1, 'open'], [$q1['number'], $q1['version'], $q1['status']]);
        $this->assertSame(now()->addDays(10)->toDateString(), $q1['valid_until']);
        $other = $this->quotes->save($seller, $this->tenant, ['state' => $state, 'total' => 100]);
        $this->assertSame(2, $other['number']);

        // Nova versão: mesmo número, a anterior sai da lista
        $q2 = $this->quotes->save($seller, $this->tenant, ['id' => $q1['id'], 'state' => $state, 'title' => 'Uniformes', 'total' => 90]);
        $this->assertSame([1, 2], [$q2['number'], $q2['version']]);
        $this->assertSame('replaced', DB::table('pdv_quotes')->where('id', $q1['id'])->value('status'));
        $this->assertSame([2, 1], array_column($this->quotes->list($this->tenant, null, null), 'number'));
        $this->assertCount(2, $this->quotes->get($this->tenant, $q2['id'])['versions']);
        try {
            $this->quotes->save($seller, $this->tenant, ['id' => $q1['id'], 'state' => $state]);
            $this->fail('versão antiga não pode ser revisada');
        } catch (InvalidArgumentException) {
        }

        $this->assertSame('approved', $this->quotes->setStatus($seller, $this->tenant, $q2['id'], 'approved')['status']);
        $sale = $this->pdv->saveSale($seller, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'items' => $this->items(), 'discount' => 0, 'quote_id' => $q2['id'],
            'payments' => [['method' => 'pix_manual', 'amount' => 100]],
        ]);
        $row = DB::table('pdv_quotes')->where('id', $q2['id'])->first();
        $this->assertSame(['converted', $sale['id']], [$row->status, $row->order_id]);
        // O mesmo orçamento aberto em outro caixa não vira uma segunda venda
        $before = DB::table('service_orders')->count();
        try {
            $this->pdv->saveSale($seller, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'items' => $this->items(), 'discount' => 0, 'quote_id' => $q2['id'],
                'payments' => [['method' => 'pix_manual', 'amount' => 100]]]);
            $this->fail('orçamento convertido duas vezes');
        } catch (InvalidArgumentException) {
        }
        $this->assertSame($before, DB::table('service_orders')->count());
        $this->assertSame(['open'], array_column($this->quotes->list($this->tenant, 'open', null), 'status'));
    }

    public function test_vencido_e_permissoes(): void
    {
        $seller = $this->person(['can_create_sale' => true]);
        $q = $this->quotes->save($seller, $this->tenant, ['state' => ['items' => $this->items()], 'total' => 100, 'valid_days' => 1]);
        DB::table('pdv_quotes')->where('id', $q['id'])->update(['valid_until' => now()->subDay()->toDateString()]);
        $this->assertSame([$q['id']], array_column($this->quotes->list($this->tenant, 'expired', null), 'id'));
        $this->assertSame([], $this->quotes->list($this->tenant, 'open', null));
        $this->assertTrue($this->quotes->get($this->tenant, $q['id'])['expired']);

        $nobody = $this->person(['can_create_sale' => false]);
        $this->expectException(InvalidArgumentException::class);
        $this->quotes->save($nobody, $this->tenant, ['state' => ['items' => $this->items()]]);
    }

    public function test_envio_pede_cliente(): void
    {
        $seller = $this->person(['can_create_sale' => true]);
        $q = $this->quotes->save($seller, $this->tenant, ['state' => ['items' => $this->items()], 'total' => 100]);
        $this->expectExceptionMessage('Escolha o cliente');
        $this->quotes->send($seller, $this->tenant, $q['id']);
    }
}
