<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\LoyaltyService;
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

    public function test_faturamento_em_partes(): void
    {
        $seller = $this->person(['can_create_sale' => true, 'can_give_discount' => true]);
        $state = ['items' => [['product_id' => $this->product, 'quantity' => 10, 'unit_price' => 10, 'discount' => 10],
            ['description' => 'Instalação', 'quantity' => 1, 'unit_price' => 50, 'discount' => 0]], 'discount' => 15];
        $q = $this->quotes->save($seller, $this->tenant, ['state' => $state, 'total' => 125]);
        $pay = fn (float $v) => [['method' => 'pix_manual', 'amount' => $v]];

        // 1ª venda: 4 camisas. Fica o resto, com os descontos proporcionais
        $s1 = $this->pdv->saveSale($seller, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'quote_id' => $q['id'], 'discount' => 0,
            'items' => [['product_id' => $this->product, 'quantity' => 4, 'unit_price' => 10, 'discount' => 4]], 'payments' => $pay(36)]);
        $got = $this->quotes->get($this->tenant, $q['id']);
        $this->assertSame('partial', $got['status']);
        $this->assertEquals([6, 6], [$got['state']['items'][0]['quantity'], $got['state']['items'][0]['discount']]);
        $this->assertSame('Instalação', $got['state']['items'][1]['description']);
        $this->assertEquals(15, $got['state']['discount']); // a 1ª venda não usou o desconto geral: ele fica para o resto
        $this->assertEquals(89, $got['total']); // 54 + 50 − 15
        $this->assertSame([$s1['id']], $got['billed_orders']);
        $this->assertSame([$q['id']], array_column($this->quotes->list($this->tenant, 'partial', null), 'id'));
        try {
            $this->quotes->setStatus($seller, $this->tenant, $q['id'], 'approved');
            $this->fail('faturado em parte só pode ser cancelado');
        } catch (InvalidArgumentException) {
        }

        // Venda sem nenhum item do orçamento não conta como faturada
        try {
            $this->pdv->saveSale($seller, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'quote_id' => $q['id'], 'discount' => 0,
                'items' => [['description' => 'Outra coisa', 'quantity' => 1, 'unit_price' => 5]], 'payments' => $pay(5)]);
            $this->fail('venda sem item do orçamento');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('nenhum item do orçamento', $e->getMessage());
        }
        $this->assertSame('partial', DB::table('pdv_quotes')->where('id', $q['id'])->value('status'));

        // 2ª venda leva o resto: vira venda, com as duas vendas ligadas
        $s2 = $this->pdv->saveSale($seller, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'quote_id' => $q['id'], 'discount' => 15,
            'items' => [['product_id' => $this->product, 'quantity' => 6, 'unit_price' => 10, 'discount' => 6], ['description' => 'instalação', 'quantity' => 1, 'unit_price' => 50]],
            'payments' => $pay(89)]);
        $row = $this->quotes->get($this->tenant, $q['id']);
        $this->assertSame(['converted', $s2['id'], [$s1['id'], $s2['id']]], [$row['status'], $row['order_id'], $row['billed_orders']]);
    }

    public function test_aviso_automatico_por_situacao(): void
    {
        $admin = $this->person(['can_create_sale' => true]);
        $loyalty = app(LoyaltyService::class);
        $saved = $loyalty->save($this->tenant, ['status_actions' => [
            'completed' => ['auto' => true, 'message' => 'Oi {nome}, a OS {numero} ficou pronta: {valor}'], 'nada' => ['auto' => true], 'open' => ['auto' => false],
        ]]);
        $this->assertSame(['completed'], array_keys((array) $saved['status_actions']));
        // Salvar sem mandar os avisos (tela antiga) não apaga o que foi configurado
        $this->assertSame(['completed'], array_keys((array) $loyalty->save($this->tenant, [])['status_actions']));

        $os = $this->pdv->saveSale($admin, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'status' => 'open', 'items' => $this->items(), 'discount' => 0, 'payments' => [['method' => 'pix_manual', 'amount' => 100]]]);
        $open = $this->pdv->saveSale($admin, ['id' => $os['id'], 'tenant_id' => $this->tenant, 'store_id' => $this->store, 'status' => 'in_progress', 'items' => $this->items(), 'discount' => 0, 'payments' => [['method' => 'pix_manual', 'amount' => 100]]]);
        $this->assertArrayNotHasKey('notified', $open); // situação sem aviso automático
        $done = $this->pdv->saveSale($admin, ['id' => $os['id'], 'tenant_id' => $this->tenant, 'store_id' => $this->store, 'status' => 'completed', 'items' => $this->items(), 'discount' => 0, 'payments' => [['method' => 'pix_manual', 'amount' => 100]]]);
        $this->assertFalse($done['notified']); // tentou avisar sozinho (sem cliente, não manda)

        $this->expectExceptionMessage('até 1.000 caracteres');
        $loyalty->save($this->tenant, ['status_actions' => ['completed' => ['auto' => true, 'message' => str_repeat('a', 1001)]]]);
    }

    public function test_mesmo_produto_em_precos_diferentes(): void
    {
        $state = ['items' => [['product_id' => 'p1', 'quantity' => 1, 'unit_price' => 100], ['product_id' => 'p1', 'quantity' => 1, 'unit_price' => 50]]];
        [$rest, $total, $took] = QuoteService::remaining($state, [['product_id' => 'p1', 'quantity' => 1, 'unit_price' => 50]]);
        $this->assertSame([100.0, 1.0], [$total, $took]);
        $this->assertEquals(100, $rest[0]['unit_price']);
    }
}
