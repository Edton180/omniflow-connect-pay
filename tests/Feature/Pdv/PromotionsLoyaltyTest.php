<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Pdv\LoyaltyService;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\PriceRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** PDV rodada 4: promoções, limite de crédito do cliente, limite de desconto do operador e cashback. */
class PromotionsLoyaltyTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private Viewer $admin;

    private PdvService $pdv;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Mercado', 'slug' => 'mercado-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Refrigerante', 'unit_price' => 10, 'stock_quantity' => 100, 'is_active' => true]);
        $this->admin = $this->person();
        $this->admin->isSuperAdmin = true;
        $this->pdv = app(PdvService::class);
    }

    private function person(array $perms = []): Viewer
    {
        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $v->id, 'name' => 'Op', 'email' => $v->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $v->id, 'tenant_id' => $this->tenant, 'full_name' => 'Operador']);
        if ($perms) {
            DB::table('pdv_permissions')->insert(['id' => Schema::newId(), 'user_id' => $v->id, 'tenant_id' => $this->tenant] + $perms);
        }

        return $v;
    }

    private function sale(float $qty, float $price, float $itemDiscount = 0, ?Viewer $v = null, array $extra = []): array
    {
        $total = round($qty * $price - $itemDiscount - (float) ($extra['discount'] ?? 0), 2);

        return $this->pdv->saveSale($v ?? $this->admin, array_merge([
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'quantity' => $qty, 'unit_price' => $price, 'discount' => $itemDiscount]],
            'payments' => [['method' => 'pix_manual', 'amount' => $total]],
        ], $extra));
    }

    private function product(array $fields): void
    {
        DB::table('products')->where('id', $this->product)->update($fields);
    }

    public function test_regras_de_preco(): void
    {
        $p = (object) ['unit_price' => 10, 'promo_price' => 8, 'promo_start' => '2026-12-01', 'promo_end' => '2026-12-31', 'wholesale_price' => 7, 'wholesale_min_qty' => 12, 'take_qty' => 3, 'pay_qty' => 2];
        $this->assertSame(['unit_price' => 8.0, 'discount' => 0.0, 'rule' => 'promo'], PriceRules::apply($p, 1, '2026-12-18'));
        $this->assertSame(10.0, PriceRules::apply($p, 1, '2027-01-01')['unit_price']);
        // 7 unidades no leve 3 pague 2: 2 saem de graça
        $this->assertSame(['unit_price' => 8.0, 'discount' => 16.0, 'rule' => 'take_pay'], PriceRules::apply($p, 7, '2026-12-18'));
        // atacarejo vale fora do período e ganha da oferta
        $this->assertSame(['unit_price' => 7.0, 'discount' => 0.0, 'rule' => 'wholesale'], PriceRules::apply($p, 12, '2027-01-01'));
        $this->assertSame(10.0, PriceRules::apply((object) ['unit_price' => 10], 5)['unit_price']);
    }

    public function test_operador_sem_permissao_de_preco_e_desconto_vende_na_promocao(): void
    {
        $op = $this->person(['can_create_sale' => true, 'can_give_discount' => false, 'can_change_price' => false]);
        $this->product(['promo_price' => 8, 'promo_start' => now()->subDay()->toDateString(), 'promo_end' => now()->addDay()->toDateString(), 'take_qty' => 3, 'pay_qty' => 2]);
        $sale = $this->sale(3, 8, 8, $op);
        $this->assertEquals(16, $sale['total_value']);

        // desconto além da promoção continua bloqueado
        $this->expectException(InvalidArgumentException::class);
        $this->sale(3, 8, 9, $op);
    }

    public function test_preco_fora_da_promocao_e_bloqueado(): void
    {
        $op = $this->person(['can_create_sale' => true, 'can_change_price' => false]);
        $this->product(['promo_price' => 8, 'promo_end' => now()->subDay()->toDateString()]);
        $this->expectException(InvalidArgumentException::class);
        $this->sale(1, 8, 0, $op);
    }

    public function test_limite_de_desconto_do_operador(): void
    {
        $op = $this->person(['can_create_sale' => true, 'can_give_discount' => true, 'can_change_price' => false, 'max_discount_percent' => 10]);
        $this->assertEquals(90, $this->sale(10, 10, 0, $op, ['discount' => 10])['total_value']);
        try {
            $this->sale(10, 10, 5, $op, ['discount' => 6]);
            $this->fail('passou do limite de 10%');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('limite de desconto é 10%', $e->getMessage());
        }
        // o administrador não tem limite
        $this->assertEquals(50, $this->sale(10, 10, 0, null, ['discount' => 50])['total_value']);
    }

    public function test_limite_de_credito_do_cliente(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Rita', 'phone' => '5511900001111']);
        DB::table('contacts')->where('id', $contact['id'])->update(['credit_limit' => 100]);
        $carne = fn (float $qty) => $this->sale($qty, 10, 0, null, ['contact_id' => $contact['id'],
            'payments' => [['method' => 'carne', 'amount' => $qty * 10, 'installments' => 2, 'first_due' => now()->subDays(40)->toDateString()]]]);

        $first = $carne(6);
        $status = $this->pdv->customerStatus($this->tenant, $contact['id']);
        $this->assertSame(60.0, $status['open']);
        $this->assertSame(40.0, $status['available']);
        $this->assertSame(2, $status['overdue_count']);
        try {
            $carne(5);
            $this->fail('passou do limite');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('Disponível: R$ 40,00', $e->getMessage());
        }
        $carne(4);
        // editar a mesma venda não conta as parcelas dela duas vezes
        $this->pdv->saveSale($this->admin, ['tenant_id' => $this->tenant, 'id' => $first['id'], 'contact_id' => $contact['id'],
            'items' => [['product_id' => $this->product, 'quantity' => 6, 'unit_price' => 10]],
            'payments' => [['method' => 'carne', 'amount' => 60, 'installments' => 1]]]);
        $this->assertSame(0.0, $this->pdv->customerStatus($this->tenant, $contact['id'])['available']);
    }

    public function test_cashback_gera_credito_usa_e_estorna_na_devolucao(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Rita', 'phone' => '5511900001111']);
        app(LoyaltyService::class)->save($this->tenant, ['cashback_percent' => 5, 'cashback_min_purchase' => 50]);

        $this->assertSame(0.0, $this->sale(4, 10, 0, null, ['contact_id' => $contact['id']])['cashback']); // abaixo da compra mínima
        $sale = $this->sale(10, 10, 0, null, ['contact_id' => $contact['id']]);
        $this->assertSame(5.0, $sale['cashback']);
        $this->assertSame(5.0, $this->pdv->creditBalance($this->tenant, $contact['id']));

        // usa o cashback: a parte paga com crédito não gera cashback novo
        $next = $this->sale(6, 10, 0, null, ['contact_id' => $contact['id'], 'payments' => [['method' => 'store_credit', 'amount' => 5], ['method' => 'cash', 'amount' => 55]]]);
        $this->assertSame(2.75, $next['cashback']);
        $this->assertSame(2.75, $this->pdv->creditBalance($this->tenant, $contact['id']));

        // devolve metade da primeira venda: metade do cashback dela sai
        $item = DB::table('service_order_items')->where('service_order_id', $sale['id'])->value('id');
        $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $item, 'quantity' => 5]], 'store_credit', null, null);
        $this->assertSame(50.25, $this->pdv->creditBalance($this->tenant, $contact['id'])); // 2,75 + 50 da devolução - 2,50

        // cancelar a segunda venda tira o cashback dela e devolve o crédito usado
        $this->pdv->cancelSale($this->admin, $next['id'], 'x');
        $this->assertSame(52.5, $this->pdv->creditBalance($this->tenant, $contact['id']));
    }

    public function test_cashback_acima_de_50_por_cento_e_recusado(): void
    {
        $this->expectException(InvalidArgumentException::class);
        app(LoyaltyService::class)->save($this->tenant, ['cashback_percent' => 80]);
    }

    public function test_pix_do_caixa_e_teclas_de_atalho(): void
    {
        $loyalty = app(LoyaltyService::class);
        $s = $loyalty->save($this->tenant, ['pix_key' => ' loja@exemplo.com ', 'pix_name' => 'Mercado Bom', 'pix_city' => 'Curitiba', 'shortcuts' => ['finish' => 'F12', 'payment' => 'F2', 'xx' => 'F3']]);
        $this->assertSame('loja@exemplo.com', $s['pix_key']);
        $this->assertSame(['finish' => 'F12', 'payment' => 'F2'], (array) $s['shortcuts']); // ação desconhecida é ignorada

        // sem chave, nome e cidade são limpos; sem atalhos volta ao padrão
        $s = $loyalty->save($this->tenant, []);
        $this->assertSame('', $s['pix_name']);
        $this->assertSame([], (array) $s['shortcuts']);

        foreach ([
            ['pix_key' => 'x@y.com', 'pix_name' => '', 'pix_city' => 'Rio'], // falta o nome
            ['pix_key' => 'x@y.com', 'pix_name' => 'Loja', 'pix_city' => 'Cidade com nome grande'], // cidade passa de 15
            ['shortcuts' => ['finish' => 'A']], // só F1 a F12
            ['shortcuts' => ['finish' => 'F2', 'payment' => 'F2']], // tecla repetida
        ] as $bad) {
            try {
                $loyalty->save($this->tenant, $bad);
                $this->fail('Deveria recusar: '.json_encode($bad));
            } catch (InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function test_relatorio_de_vendas_com_comissao_e_curva_abc(): void
    {
        $seller = $this->person(['can_create_sale' => true, 'commission_percent' => 2]);
        $other = Schema::newId();
        DB::table('products')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'Bala', 'unit_price' => 1, 'cost_price' => 0.5, 'stock_quantity' => 100, 'is_active' => true]);
        $this->sale(10, 10, 0, null, ['assigned_to' => $seller->id]);
        $this->pdv->saveSale($this->admin, ['tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $other, 'quantity' => 5, 'unit_price' => 1]], 'payments' => [['method' => 'cash', 'amount' => 5]]]);

        $r = app(\App\Services\Pdv\SalesReportService::class)->sales($this->tenant, now()->toDateString(), now()->toDateString());
        $this->assertSame(2, $r['count']);
        $this->assertSame(105.0, $r['net']);
        $this->assertSame(['Operador', 100.0, 2.0], [$r['by_seller'][0]['name'], $r['by_seller'][0]['total'], $r['by_seller'][0]['commission']]);
        $this->assertSame(['Refrigerante', 'A'], [$r['products'][0]['name'], $r['products'][0]['class']]);
        $this->assertSame(['C', 2.5], [$r['products'][1]['class'], $r['products'][1]['profit']]);
    }

    public function test_comprovante_pelo_whatsapp_precisa_de_cliente(): void
    {
        $sale = $this->sale(1, 10);
        $this->expectException(InvalidArgumentException::class);
        $this->pdv->sendReceipt($sale['id']);
    }
}
