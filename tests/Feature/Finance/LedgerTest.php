<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Finance;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Finance\FinanceService;
use App\Services\Finance\LedgerService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Financeiro parte 2: contas, saldos, transferências, pagamento que sai da conta e fechamento do PDV. */
class LedgerTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $owner;

    private LedgerService $l;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->owner = new Viewer;
        $this->owner->id = Schema::newId();
        $this->owner->tenantIds = [$this->tenant];
        $this->owner->adminTenantIds = [$this->tenant];
        $this->l = app(LedgerService::class);
    }

    private function balance(string $id): float
    {
        return collect($this->l->accounts($this->tenant))->firstWhere('id', $id)['balance'];
    }

    public function test_saldo_lancamentos_e_transferencia(): void
    {
        $drawer = $this->l->saveAccount($this->tenant, ['name' => 'Gaveta', 'kind' => 'cash', 'opening_balance' => 200]);
        $bank = $this->l->saveAccount($this->tenant, ['name' => 'Banco', 'kind' => 'bank', 'opening_balance' => 1000]);
        $this->assertTrue((bool) $drawer['is_default'], 'a primeira conta vira a padrão');
        $this->assertFalse((bool) $bank['is_default']);

        $this->l->addManual($this->tenant, $this->owner->id, ['account_id' => $drawer['id'], 'direction' => 'in', 'amount' => 50, 'description' => 'Venda avulsa', 'date' => '2026-12-10']);
        $this->l->transfer($this->tenant, $this->owner->id, ['from_account_id' => $drawer['id'], 'to_account_id' => $bank['id'], 'amount' => 150, 'date' => '2026-12-11', 'description' => 'Depósito']);
        $this->assertSame(100.0, $this->balance($drawer['id']));
        $this->assertSame(1150.0, $this->balance($bank['id']));

        $st = $this->l->statement($this->tenant, $drawer['id'], '2026-12-11', '2026-12-31');
        $this->assertSame(250.0, $st['opening'], 'saldo antes do período: 200 iniciais + 50 do dia 10');
        $this->assertSame(100.0, $st['closing']);
        $this->assertStringContainsString('Transferência para Banco · Depósito', $st['transactions'][0]['description']);

        $this->l->deleteTransaction($this->tenant, $st['transactions'][0]['id']);
        $this->assertSame(250.0, $this->balance($drawer['id']));
        $this->assertSame(1000.0, $this->balance($bank['id']), 'apagar a transferência apaga as duas pontas');

        $this->assertSame('disabled', $this->l->deleteAccount($this->tenant, $drawer['id']), 'conta com lançamento só desativa');
        $ofx = $this->l->saveAccount($this->tenant, ['name' => 'Extrato']);
        DB::table('finance_bank_lines')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'account_id' => $ofx['id'], 'fitid' => 'X1', 'date' => '2026-12-10', 'amount' => 10, 'description' => 'Pix']);
        $this->assertSame('disabled', $this->l->deleteAccount($this->tenant, $ofx['id']), 'extrato importado não some com a conta');
        $this->assertSame('deleted', $this->l->deleteAccount($this->tenant, $this->l->saveAccount($this->tenant, ['name' => 'Vazia'])['id']));

        $cat = app(FinanceService::class)->saveCategory($this->tenant, ['name' => 'Tarifa', 'kind' => 'expense']);
        $this->l->addManual($this->tenant, null, ['account_id' => $bank['id'], 'direction' => 'out', 'amount' => 5, 'description' => 'Tarifa do mês', 'category_id' => $cat['id'], 'date' => '2026-12-12']);
        $this->assertSame('disabled', app(FinanceService::class)->deleteCategory($this->tenant, $cat['id']), 'categoria usada no extrato só desativa');

        // Mais de 2000 lançamentos no período: a lista é cortada, mas o saldo final soma todos
        $rows = [];
        for ($i = 0; $i < 2001; $i++) {
            $rows[] = ['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'account_id' => $bank['id'], 'direction' => 'in', 'amount' => 1, 'description' => 'x', 'date' => '2026-11-15', 'source' => 'manual'];
        }
        foreach (array_chunk($rows, 500) as $chunk) {
            DB::table('finance_transactions')->insert($chunk);
        }
        $st = $this->l->statement($this->tenant, $bank['id'], '2026-11-01', '2026-11-30');
        $this->assertCount(2000, $st['transactions']);
        $this->assertSame(3001.0, $st['closing']);
        $this->expectException(InvalidArgumentException::class);
        $this->l->transfer($this->tenant, null, ['from_account_id' => $bank['id'], 'to_account_id' => $bank['id'], 'amount' => 1]);
    }

    public function test_pagar_conta_sai_da_conta_e_desfazer_volta(): void
    {
        $bank = $this->l->saveAccount($this->tenant, ['name' => 'Banco', 'opening_balance' => 500]);
        $f = app(FinanceService::class);
        $p = $f->savePayable($this->owner, $this->tenant, ['description' => 'Energia', 'amount' => 120, 'due_date' => '2026-12-20'])[0];
        $f->payPayable($this->tenant, $p['id'], ['paid_amount' => 125.5, 'account_id' => $bank['id'], 'paid_date' => '2026-12-21']);
        $this->assertSame(374.5, $this->balance($bank['id']));
        $t = DB::table('finance_transactions')->where('source', 'payable')->first();
        try {
            $this->l->deleteTransaction($this->tenant, $t->id);
            $this->fail('lançamento do pagamento não se apaga pelo extrato');
        } catch (InvalidArgumentException) {
        }
        $f->reopenPayable($this->tenant, $p['id']);
        $this->assertSame(500.0, $this->balance($bank['id']));
    }

    public function test_fechamento_do_caixa_lanca_dinheiro_na_gaveta_e_o_resto_no_banco(): void
    {
        $drawer = $this->l->saveAccount($this->tenant, ['name' => 'Gaveta', 'kind' => 'cash']);
        $bank = $this->l->saveAccount($this->tenant, ['name' => 'Banco']);
        app(FinanceService::class)->saveSettings($this->tenant, ['pdv_cash_account_id' => $drawer['id'], 'pdv_bank_account_id' => $bank['id']]);
        $store = Schema::newId();
        DB::table('stores')->insert(['id' => $store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        DB::table('users')->insert(['id' => $this->owner->id, 'name' => 'Dono', 'email' => $this->owner->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->owner->id, 'tenant_id' => $this->tenant, 'full_name' => 'Dono']);
        DB::table('pdv_permissions')->insert(['id' => Schema::newId(), 'user_id' => $this->owner->id, 'tenant_id' => $this->tenant, 'can_create_sale' => true]);
        $pdv = app(PdvService::class);
        $reg = $pdv->openRegister($this->owner, $this->tenant, $store, 100);
        DB::table('service_orders')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'title' => 'Venda', 'order_number' => 1, 'status' => 'completed',
            'cash_register_id' => $reg['id'], 'total_value' => 300, 'payment_details' => json_encode([
                ['method' => 'cash', 'amount' => 80], ['method' => 'pix_manual', 'amount' => 100], ['method' => 'credit_card', 'amount' => 40], ['method' => 'credit_installments', 'amount' => 30], ['method' => 'carne', 'amount' => 50], ['method' => 'boleto', 'amount' => 20]])]);
        // Devolução em dinheiro maior que as vendas em dinheiro e um estorno aprovado no cartão
        DB::table('cash_movements')->insert(['id' => Schema::newId(), 'cash_register_id' => $reg['id'], 'type' => 'refund', 'amount' => 90, 'created_by' => $this->owner->id, 'created_at' => now()]);
        $terminal = Schema::newId();
        DB::table('tef_terminals')->insert(['id' => $terminal, 'tenant_id' => $this->tenant, 'name' => 'Maquininha', 'provider' => 'simulado']);
        DB::table('tef_transactions')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'terminal_id' => $terminal, 'cash_register_id' => $reg['id'],
            'kind' => 'refund', 'status' => 'approved', 'method' => 'credit', 'amount' => 40]);

        $pdv->closeRegister($this->owner, $reg['id'], 90, null);
        $this->assertSame(-10.0, $this->balance($drawer['id']), 'a devolução sai da gaveta mesmo maior que as vendas em dinheiro');
        $this->assertSame(130.0, $this->balance($bank['id']), 'carnê e boleto não são dinheiro recebido; o estorno no cartão sai do banco');

        $pdv->reopenRegister($this->owner, $reg['id']);
        $this->assertSame(0.0, $this->balance($bank['id']), 'reabrir o caixa desfaz o lançamento');
        $pdv->closeRegister($this->owner, $reg['id'], 90, null);
        $this->assertSame(130.0, $this->balance($bank['id']), 'fechar de novo não duplica');
    }
}
