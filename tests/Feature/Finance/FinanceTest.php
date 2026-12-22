<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Finance;

use App\Data\Schema;
use App\Data\Viewer;
use App\Models\User;
use App\Services\Finance\FinanceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use InvalidArgumentException;
use Tests\TestCase;

/** Financeiro parte 1: contas a pagar em parcelas, contas fixas do mês, categorias e aviso de vencimento. */
class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $owner;

    private FinanceService $f;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->owner = new Viewer;
        $this->owner->id = Schema::newId();
        $this->owner->tenantIds = [$this->tenant];
        $this->f = app(FinanceService::class);
    }

    private function expense(): string
    {
        return collect($this->f->categories($this->tenant))->firstWhere('name', 'Aluguel')['id'];
    }

    public function test_categorias_padrao_e_exclusao_de_categoria_em_uso(): void
    {
        $cats = collect($this->f->categories($this->tenant));
        $this->assertSame(count(FinanceService::DEFAULT_CATEGORIES['income']) + count(FinanceService::DEFAULT_CATEGORIES['expense']), $cats->count());
        $this->assertCount($cats->count(), $this->f->categories($this->tenant), 'não duplica ao listar de novo');
        $this->assertSame(1, DB::table('finance_categories')->where('tenant_id', $this->tenant)->where('name', 'Aluguel')->count());

        $rent = $this->expense();
        $this->f->savePayable($this->owner, $this->tenant, ['description' => 'Aluguel', 'amount' => 1500, 'due_date' => '2026-12-10', 'category_id' => $rent]);
        $this->assertSame('disabled', $this->f->deleteCategory($this->tenant, $rent));
        $this->assertFalse((bool) DB::table('finance_categories')->where('id', $rent)->value('is_active'));
        $free = $this->f->saveCategory($this->tenant, ['name' => 'Marketing', 'kind' => 'expense']);
        $this->assertSame('deleted', $this->f->deleteCategory($this->tenant, $free['id']));

        $income = $cats->firstWhere('kind', 'income')['id'];
        $this->expectException(InvalidArgumentException::class);
        $this->f->savePayable($this->owner, $this->tenant, ['description' => 'X', 'amount' => 10, 'due_date' => '2026-12-10', 'category_id' => $income]);
    }

    public function test_conta_em_parcelas_pagar_e_desfazer(): void
    {
        $rows = $this->f->savePayable($this->owner, $this->tenant, ['description' => 'Nota 123', 'supplier_name' => 'Distribuidora', 'amount' => 100, 'due_date' => '2027-01-31', 'installments' => 3]);
        $this->assertCount(3, $rows);
        $this->assertSame([33.33, 33.33, 33.34], array_map(fn ($r) => (float) $r['amount'], $rows));
        $this->assertSame(['2027-01-31', '2027-02-28', '2027-03-31'], array_column($rows, 'due_date'));
        $this->assertSame($rows[0]['group_id'], $rows[2]['group_id']);

        $paid = $this->f->payPayable($this->tenant, $rows[0]['id'], ['paid_amount' => 35, 'payment_method' => 'pix', 'paid_date' => '2027-01-30']);
        $this->assertSame('paid', $paid['status']);
        $this->assertSame(35.0, (float) $paid['paid_amount']);
        $this->travelTo('2026-12-22 10:00:00');
        $this->assertSame(0.0, $this->f->payables($this->tenant, [])['totals']['paid_month'], 'pagamento com data no mês que vem não entra no mês de hoje');
        $this->travelBack();
        try {
            $this->f->savePayable($this->owner, $this->tenant, ['id' => $rows[0]['id'], 'description' => 'Y', 'amount' => 1, 'due_date' => '2027-01-31']);
            $this->fail('conta paga não pode ser editada');
        } catch (InvalidArgumentException) {
        }
        $this->assertSame('pending', $this->f->reopenPayable($this->tenant, $rows[0]['id'])['status']);
        $this->assertSame('cancelled', $this->f->cancelPayable($this->tenant, $rows[1]['id'])['status']);

        $list = $this->f->payables($this->tenant, ['status' => 'open']);
        $this->assertCount(2, $list['payables']);
        $this->assertSame(66.67, $list['totals']['open']);
    }

    public function test_conta_fixa_gera_uma_vez_por_mes_e_comeca_no_mes_seguinte_se_o_dia_ja_passou(): void
    {
        $this->travelTo('2027-02-20 10:00:00');
        $this->f->saveRecurring($this->tenant, ['description' => 'Aluguel', 'amount' => 1500, 'day_of_month' => 5, 'category_id' => $this->expense()]);
        $this->f->saveRecurring($this->tenant, ['description' => 'Internet', 'amount' => 99.9, 'day_of_month' => 31]);
        $this->assertSame(['2027-02-28'], DB::table('accounts_payable')->pluck('due_date')->all(), 'aluguel (dia 5) começa em março; internet cai no último dia de fevereiro');

        $this->assertSame(0, $this->f->generate($this->tenant, '2027-02-21'), 'não gera de novo no mesmo mês');
        $this->assertSame(2, $this->f->generate($this->tenant, '2027-03-01'));
        $this->assertSame(['2027-02-28', '2027-03-05', '2027-03-31'], DB::table('accounts_payable')->orderBy('due_date')->pluck('due_date')->all());
    }

    public function test_aviso_de_vencimento_lista_vencidas_e_proximas_uma_vez_por_dia(): void
    {
        $this->f->savePayable($this->owner, $this->tenant, ['description' => 'Energia', 'amount' => 300, 'due_date' => '2027-03-01']);
        $this->f->savePayable($this->owner, $this->tenant, ['description' => 'Fornecedor', 'amount' => 200, 'due_date' => '2027-03-03']);
        $this->f->savePayable($this->owner, $this->tenant, ['description' => 'Longe', 'amount' => 50, 'due_date' => '2027-03-20']);

        $text = $this->f->alertText($this->tenant, '2027-03-02');
        $this->assertStringContainsString('1 vencida(s)', $text);
        $this->assertStringContainsString('Energia: R$ 300,00, venceu 01/03', $text);
        $this->assertStringContainsString('Fornecedor: R$ 200,00, vence 03/03', $text);
        $this->assertStringNotContainsString('Longe', $text);
        $this->assertNull($this->f->alertText($this->tenant, '2027-02-01'));

        $this->f->saveSettings($this->tenant, ['alert_whatsapp' => true, 'alert_days' => 1]);
        $this->f->sendAlert($this->tenant, '2027-03-02');
        $this->assertSame('2027-03-02', DB::table('finance_settings')->where('tenant_id', $this->tenant)->value('last_alert_date'));
        $this->f->saveSettings($this->tenant, ['alert_whatsapp' => false]);
        $this->assertSame(0, $this->f->sendAlert($this->tenant, '2027-03-03'));
        $this->assertSame('2027-03-02', DB::table('finance_settings')->where('tenant_id', $this->tenant)->value('last_alert_date'));
    }

    public function test_categoria_de_receita_na_conta_a_receber(): void
    {
        $sales = collect($this->f->categories($this->tenant))->firstWhere('name', 'Vendas')['id'];
        $id = Schema::newId();
        DB::table('accounts_receivable')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'amount' => 80, 'due_date' => '2027-01-10', 'status' => 'pending']);
        $this->f->setReceivableCategory($this->tenant, $id, $sales);
        $this->assertSame($sales, DB::table('accounts_receivable')->where('id', $id)->value('category_id'));
        $this->expectException(InvalidArgumentException::class);
        $this->f->setReceivableCategory($this->tenant, $id, $this->expense());
    }

    public function test_so_o_administrador_da_empresa_usa_o_financeiro(): void
    {
        $make = function (string $role, string $tenant) {
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $role, 'email' => $id.'@t.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $role]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

            return User::findOrFail($id);
        };
        DB::table('tenants')->where('id', $this->tenant)->update(['is_active' => true]);
        $other = Schema::newId();
        DB::table('tenants')->insert(['id' => $other, 'name' => 'Outra', 'slug' => 'outra-'.substr($other, 0, 6), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        $this->actingAs($make('agent', $this->tenant));
        $this->postJson('/api/functions/finance', ['action' => 'payables'])->assertStatus(403);
        $this->actingAs($make('tenant_admin', $this->tenant));
        $this->postJson('/api/functions/finance', ['action' => 'payables'])->assertOk()->assertJsonPath('totals.open', 0);
        $this->postJson('/api/functions/finance', ['action' => 'payables', 'tenant_id' => $other])->assertStatus(403);
    }
}
