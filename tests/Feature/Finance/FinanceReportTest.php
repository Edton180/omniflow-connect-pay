<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Finance;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Finance\BusinessPanelService;
use App\Services\Finance\FinanceReportService;
use App\Services\Finance\FinanceService;
use App\Services\Finance\LedgerService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** DRE (vendas, devolução, custo, taxa, despesas por categoria) e fluxo de caixa projetado. */
class FinanceReportTest extends TestCase
{
    use RefreshDatabase;

    public function test_dre_e_fluxo_de_caixa(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $owner = new Viewer;
        $owner->id = Schema::newId();
        $owner->tenantIds = [$tenant];
        $owner->adminTenantIds = [$tenant];
        $l = app(LedgerService::class);
        $f = app(FinanceService::class);
        $tz = 'America/Sao_Paulo';
        $today = CarbonImmutable::now($tz);
        $month = $today->startOfMonth()->toDateString();

        $product = Schema::newId();
        DB::table('products')->insert(['id' => $product, 'tenant_id' => $tenant, 'name' => 'Caneca', 'unit_price' => 50, 'cost_price' => 20, 'stock_quantity' => 0, 'product_type' => 'product', 'is_active' => true]);
        $order = Schema::newId();
        DB::table('service_orders')->insert(['id' => $order, 'tenant_id' => $tenant, 'title' => 'Venda', 'order_number' => 1, 'status' => 'completed', 'total_value' => 90, 'discount_value' => 10,
            'completed_at' => now()->utc(), 'created_at' => now()->utc(), 'updated_at' => now()->utc()]);
        DB::table('stock_movements')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'product_id' => $product, 'service_order_id' => $order, 'type' => 'sale', 'quantity' => -2, 'balance_after' => -2, 'created_at' => now()->utc()]);
        $rent = $f->saveCategory($tenant, ['name' => 'Aluguel', 'kind' => 'expense'])['id'];
        $f->savePayable($owner, $tenant, ['description' => 'Aluguel', 'amount' => 30, 'due_date' => $today->toDateString(), 'category_id' => $rent]);
        $bank = $l->saveAccount($tenant, ['name' => 'Banco', 'opening_balance' => 100])['id'];
        $l->addManual($tenant, $owner->id, ['account_id' => $bank, 'direction' => 'out', 'amount' => 5, 'description' => 'Tarifa', 'date' => $today->toDateString()]);

        $r = app(FinanceReportService::class);
        $dre = $r->dre($tenant, $month, $today->toDateString());
        $t = $dre['total'];
        $this->assertSame([100.0, 10.0, 90.0, 40.0, 50.0], [$t['gross'], $t['discounts'], $t['net'], $t['cogs'], $t['gross_profit']]);
        $this->assertSame(['Aluguel' => 30.0, 'Sem categoria' => 5.0], $t['expenses_by_category']);
        $this->assertSame(15.0, $t['result']);

        $f->saveRecurring($tenant, ['description' => 'Internet', 'amount' => 100, 'day_of_month' => 28]);
        $cf = $r->cashflow($tenant, 90);
        $this->assertSame(95.0, $cf['opening']);
        $this->assertGreaterThanOrEqual(30.0, $cf['days'][0]['out'], 'aluguel vence hoje');
        $this->assertGreaterThanOrEqual(2, count(array_filter($cf['days'], fn ($d) => collect($d['items'])->contains('description', 'Internet (conta fixa)'))));
        $this->assertNotNull($cf['first_negative']);

        DB::table('service_orders')->where('id', $order)->update(['payment_details' => json_encode([['method' => 'pix_manual', 'amount' => 90]])]);
        DB::table('service_order_items')->insert(['id' => Schema::newId(), 'service_order_id' => $order, 'product_id' => $product, 'description' => 'Caneca', 'quantity' => 2, 'unit_price' => 50, 'total' => 90]);
        DB::table('products')->where('id', $product)->update(['stock_min' => 3]);
        $panel = app(BusinessPanelService::class);
        $p = $panel->summary($tenant);
        $this->assertSame([1, 90.0, 90.0], [$p['today']['count'], $p['today']['total'], $p['today']['average']]);
        $this->assertSame('Pix', $p['methods'][0]['label']);
        $this->assertSame('Caneca', $p['top_products'][0]['name']);
        $this->assertSame(1, $p['low_stock']['count']);
        $this->assertSame(30.0, $p['payable_today']['total']);
        $this->assertStringContainsString('1 venda(s), R$ 90,00', $panel->text($p));
        $this->assertStringContainsString('1. Caneca: 2 un', $panel->text($p, 'top'));

        // Desconto dado no item também entra no bruto e nos descontos da DRE.
        DB::table('service_order_items')->where('service_order_id', $order)->update(['discount' => 5]);
        $t = $r->dre($tenant, $month, $today->toDateString())['total'];
        $this->assertSame([105.0, 15.0, 90.0], [$t['gross'], $t['discounts'], $t['net']]);

        // Lançamento com data futura não entra no saldo de hoje; aparece no dia dele.
        $tomorrow = $today->addDay()->toDateString();
        $l->addManual($tenant, $owner->id, ['account_id' => $bank, 'direction' => 'in', 'amount' => 40, 'description' => 'Pix agendado', 'date' => $tomorrow]);
        $cf = $r->cashflow($tenant, 90);
        $this->assertSame(95.0, $cf['opening']);
        $this->assertTrue(collect(collect($cf['days'])->firstWhere('date', $tomorrow)['items'])->contains('description', 'Pix agendado'));

        // Orçamento aprovado ainda conta como em aberto; vencido não.
        foreach ([['approved', null], ['partial', $tomorrow], ['open', '2020-01-01'], ['converted', null]] as $i => [$status, $valid]) {
            DB::table('pdv_quotes')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'number' => $i + 1, 'title' => 'Orç', 'state' => '{}', 'status' => $status, 'valid_until' => $valid]);
        }
        $this->assertSame(2, $panel->summary($tenant)['open_quotes']);
    }
}
