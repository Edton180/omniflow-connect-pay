<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Segurança do Trabalho: credenciados, custo do exame pela tabela de preço e repasse em Contas a pagar. */
class SstProvidersTest extends TestCase
{
    use RefreshDatabase;

    public function test_credenciado_custo_e_repasse(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $make = function (string $email, string $role) use ($t) {
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => $email]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => $role]);

            return User::findOrFail($id);
        };
        $admin = $make('adm@teste.dev', 'tenant_admin');
        $agent = $make('agente@teste.dev', 'agent');
        $data = function (string $op, string $table, array $values = [], ?string $rid = null) use ($admin) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($admin)->postJson('/api/data', $body);
        };
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $admin)->postJson('/api/functions/sst-billing', $body + ['tenant_id' => $t]);

        $company = $data('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->json('data.0.id');
        $emp = $data('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João', 'cpf' => '52998224725', 'status' => 'active'])->json('data.0.id');
        $exam = $data('insert', 'sst_exams', ['tenant_id' => $t, 'name' => 'Audiometria', 'kind' => 'complementar', 'is_active' => true])->json('data.0.id');
        $lab = $data('insert', 'sst_providers', ['tenant_id' => $t, 'name' => 'Laboratório Central', 'document' => '11444777000161'])->assertOk()->json('data.0.id');
        $data('insert', 'sst_providers', ['tenant_id' => $t, 'name' => ' '])->assertStatus(422);
        $data('insert', 'sst_provider_prices', ['tenant_id' => $t, 'provider_id' => $lab, 'exam_id' => $exam, 'price' => 35.5])->assertOk();

        // O custo vem da tabela; sem credenciado, o custo some
        $month = now()->format('Y-m');
        $x1 = $data('insert', 'sst_employee_exams', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'exam_id' => $exam, 'performed_at' => now()->toDateString(), 'provider_id' => $lab])->assertOk()->json('data.0');
        $this->assertEquals(35.5, $x1['provider_cost']);
        $x2 = $data('insert', 'sst_employee_exams', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'exam_id' => $exam, 'performed_at' => now()->toDateString(), 'provider_id' => $lab, 'provider_cost' => 40, 'payout_id' => Schema::newId()])->json('data.0');
        $this->assertEquals(40, $x2['provider_cost']);
        $this->assertNull($x2['payout_id']);

        $fn(['action' => 'payouts', 'period' => $month], $agent)->assertStatus(403);
        $open = $fn(['action' => 'payouts', 'period' => $month])->assertOk()->json('open');
        $this->assertSame([['provider_id' => $lab, 'name' => 'Laboratório Central', 'exams' => 2, 'total' => 75.5, 'no_price' => 0]], $open);

        $r = $fn(['action' => 'payout', 'provider_id' => $lab, 'period' => $month, 'due_date' => '2027-01-10'])->assertOk()->json();
        $this->assertEquals(75.5, $r['total']);
        $this->assertSame('pending', DB::table('accounts_payable')->where('id', $r['payable_id'])->value('status'));
        $this->assertEquals(75.5, DB::table('accounts_payable')->where('id', $r['payable_id'])->value('amount'));
        $this->assertSame([], $fn(['action' => 'payouts', 'period' => $month])->json('open'));
        $fn(['action' => 'payout', 'provider_id' => $lab, 'period' => $month])->assertStatus(422);

        // Exame repassado não muda de credenciado nem de custo; credenciado em uso não é excluído
        $data('update', 'sst_employee_exams', ['provider_cost' => 10], $x1['id'])->assertStatus(409);
        $data('update', 'sst_employee_exams', ['notes' => 'ok'], $x1['id'])->assertOk();
        $data('delete', 'sst_providers', [], $lab)->assertStatus(409);
        $fn(['action' => 'payouts', 'period' => '2026-13'])->assertStatus(422);
    }
}
