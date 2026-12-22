<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Finance;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Finance\CustomerSheetService;
use App\Services\Finance\FinanceService;
use App\Services\Finance\LedgerService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Financeiro parte 3: taxa da maquininha, multa e juros no atraso e ficha financeira do cliente. */
class FeesAndSheetTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_taxa_por_bandeira_e_parcelas(): void
    {
        $l = app(LedgerService::class);
        $l->saveCardFees($this->tenant, [
            ['method' => 'debit', 'percent' => 1.5],
            ['method' => 'credit', 'installments_from' => 1, 'installments_to' => 1, 'percent' => 3],
            ['method' => 'credit', 'installments_from' => 2, 'installments_to' => 6, 'percent' => 4.5],
            ['method' => 'credit', 'brand' => 'Elo', 'installments_from' => 1, 'installments_to' => 1, 'percent' => 3.5, 'fixed_amount' => 0.1],
        ]);
        $this->assertSame(1.5, $l->cardFee($this->tenant, 'debit_card', null, 1, 100));
        $this->assertSame(3.0, $l->cardFee($this->tenant, 'credit_card', 'VISA', 1, 100), 'sem linha da bandeira, vale a de todas');
        $this->assertSame(3.6, $l->cardFee($this->tenant, 'credit_card', 'ELO', 1, 100), 'a linha da bandeira vence');
        $this->assertSame(13.5, $l->cardFee($this->tenant, 'credit_installments', null, 3, 300));
        $this->assertSame(0.0, $l->cardFee($this->tenant, 'credit_card', null, 10, 100), 'sem faixa para 10x, sem taxa');
    }

    public function test_fechamento_desconta_a_taxa_na_conta_do_banco(): void
    {
        $l = app(LedgerService::class);
        $bank = $l->saveAccount($this->tenant, ['name' => 'Banco']);
        app(FinanceService::class)->saveSettings($this->tenant, ['pdv_bank_account_id' => $bank['id']]);
        $l->saveCardFees($this->tenant, [['method' => 'credit', 'installments_from' => 1, 'installments_to' => 12, 'percent' => 5], ['method' => 'debit', 'percent' => 2]]);
        $owner = new Viewer;
        $owner->id = Schema::newId();
        $owner->tenantIds = [$this->tenant];
        $owner->adminTenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $owner->id, 'name' => 'Dono', 'email' => $owner->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $owner->id, 'tenant_id' => $this->tenant, 'full_name' => 'Dono']);
        $store = Schema::newId();
        DB::table('stores')->insert(['id' => $store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $pdv = app(PdvService::class);
        $reg = $pdv->openRegister($owner, $this->tenant, $store, 0);
        DB::table('service_orders')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'title' => 'Venda', 'order_number' => 1, 'status' => 'completed',
            'cash_register_id' => $reg['id'], 'total_value' => 300, 'payment_details' => json_encode([
                ['method' => 'credit_installments', 'amount' => 200, 'installments' => 3], ['method' => 'debit_card', 'amount' => 100]])]);
        $pdv->closeRegister($owner, $reg['id'], 0, null);

        $fee = DB::table('finance_transactions')->where('description', 'like', 'Taxa da maquininha%')->first();
        $this->assertSame(12.0, (float) $fee->amount, '5% de 200 + 2% de 100');
        $this->assertSame(288.0, collect($l->accounts($this->tenant))->firstWhere('id', $bank['id'])['balance']);
        $pdv->reopenRegister($owner, $reg['id']);
        $this->assertSame(0, DB::table('finance_transactions')->count(), 'reabrir tira a venda e a taxa');
    }

    public function test_multa_juros_e_ficha_do_cliente(): void
    {
        $this->assertSame(100.0, CustomerSheetService::updatedAmount(100, '2027-01-10', '2027-01-10', 2, 1));
        $this->assertSame(103.0, CustomerSheetService::updatedAmount(100, '2027-01-10', '2027-02-09', 2, 1), '2% de multa + 1% em 30 dias');
        $this->assertSame(10.0, app(FinanceService::class)->saveSettings($this->tenant, ['late_fee_percent' => 50])['late_fee_percent'], 'teto de 10%');

        app(FinanceService::class)->saveSettings($this->tenant, ['late_fee_percent' => 2, 'late_interest_percent' => 1]);
        $c = Schema::newId();
        DB::table('contacts')->insert(['id' => $c, 'tenant_id' => $this->tenant, 'name' => 'Bia', 'phone' => '5511999990000', 'credit_limit' => 1000, 'created_at' => now(), 'updated_at' => now()]);
        $today = now('America/Sao_Paulo');
        foreach ([[-30, 'pending', 100], [10, 'pending', 100], [-60, 'paid', 50], [-5, 'cancelled', 999]] as [$d, $st, $a]) {
            DB::table('accounts_receivable')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $c, 'amount' => $a,
                'due_date' => $today->copy()->addDays($d)->toDateString(), 'status' => $st]);
        }
        DB::table('service_orders')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $c, 'title' => 'Venda', 'order_number' => 7, 'status' => 'completed', 'total_value' => 250]);
        DB::table('service_orders')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $c, 'title' => 'OS aberta', 'order_number' => 8, 'status' => 'open', 'total_value' => 900]);

        $s = app(CustomerSheetService::class)->sheet($this->tenant, $c);
        $this->assertCount(3, $s['receivables'], 'cancelada fica fora');
        $this->assertSame(200.0, $s['totals']['open']);
        $this->assertSame(1, $s['totals']['late_count']);
        $this->assertSame(30, $s['totals']['max_late_days']);
        $this->assertSame(103.0, $s['totals']['late_updated']);
        $this->assertSame(50.0, $s['totals']['paid']);
        $this->assertSame(800.0, $s['totals']['available']);
        $this->assertSame(1, $s['totals']['sales_count'], 'OS ainda aberta não é compra');
        $this->assertSame(250.0, $s['totals']['sales_total']);
    }
}
