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

/** Segurança do Trabalho, fase 3a: PCMSO calcula o vencimento dos exames e o ASO emitido fica travado. */
class SstPcmsoTest extends TestCase
{
    use RefreshDatabase;

    public function test_vencimento_pelo_pcmso_e_aso_emitido(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Tec', 'email' => 'tec@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => 'Tec']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'agent']);
        $u = User::findOrFail($id);
        $call = function (string $op, string $table, array $values = [], ?string $rid = null) use ($u) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($u)->postJson('/api/data', $body);
        };
        DB::table('user_roles')->where('user_id', $id)->update(['role' => 'tenant_admin']);
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->json('data.0.id');
        $role = $call('insert', 'sst_roles', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Soldador'])->json('data.0.id');
        $other = $call('insert', 'sst_roles', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Auxiliar'])->json('data.0.id');
        $emp = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'role_id' => $role, 'name' => 'João', 'cpf' => '52998224725', 'status' => 'active'])->assertOk()->json('data.0.id');
        $audio = $call('insert', 'sst_exams', ['tenant_id' => $t, 'name' => 'Audiometria', 'kind' => 'complementar'])->assertOk()->json('data.0.id');
        $clin = $call('insert', 'sst_exams', ['tenant_id' => $t, 'name' => 'Exame clínico', 'kind' => 'clinico'])->json('data.0.id');
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'role_id' => $role, 'hazard_type' => 'fisico', 'hazard' => 'Ruído'])->assertOk();
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'role_id' => $other, 'hazard_type' => 'quimico', 'hazard' => 'Poeira'])->assertOk();

        // Regras: audiometria anual para todos e semestral para soldador; clínico sem periódico
        $call('insert', 'sst_exam_rules', ['tenant_id' => $t, 'company_id' => $company, 'exam_id' => $audio, 'periodic_months' => 12])->assertOk();
        $call('insert', 'sst_exam_rules', ['tenant_id' => $t, 'company_id' => $company, 'exam_id' => $audio, 'role_id' => $role, 'periodic_months' => 6])->assertOk();
        $call('insert', 'sst_exam_rules', ['tenant_id' => $t, 'company_id' => $company, 'exam_id' => $audio, 'periodic_months' => 0])->assertStatus(422);
        $call('insert', 'sst_exam_rules', ['tenant_id' => $t, 'company_id' => $company, 'exam_id' => $clin])->assertOk();

        $aso = $call('insert', 'sst_asos', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'admissional', 'exam_date' => '2026-12-01', 'status' => 'issued'])->assertOk()->json('data.0');
        $this->assertSame('draft', $aso['status']);
        $x = $call('insert', 'sst_employee_exams', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'exam_id' => $audio, 'aso_id' => $aso['id'], 'performed_at' => '2026-12-01', 'result' => 'normal', 'next_due' => '2030-01-01'])->assertOk()->json('data.0');
        $this->assertSame('2027-06-01', $x['next_due']);
        $c = $call('insert', 'sst_employee_exams', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'exam_id' => $clin, 'aso_id' => $aso['id'], 'performed_at' => '2026-12-01'])->json('data.0');
        $this->assertNull($c['next_due']);

        // Emitir exige médico e resultado; emitido congela riscos do cargo e exames, e trava
        $call('update', 'sst_asos', ['status' => 'issued'], $aso['id'])->assertStatus(422);
        $doc = Schema::newId();
        DB::table('sst_professionals')->insert(['id' => $doc, 'tenant_id' => $t, 'name' => 'Dra. Helena', 'kind' => 'medico', 'council' => 'CRM', 'council_number' => '123']);
        $issued = $call('update', 'sst_asos', ['status' => 'issued', 'doctor_id' => $doc, 'result' => 'apto'], $aso['id'])->assertOk()->json('data.0');
        $this->assertSame(['Ruído'], array_column($issued['snapshot']['risks'], 'hazard'));
        $this->assertCount(2, $issued['snapshot']['exams']);
        $this->assertSame('Soldador', $issued['snapshot']['employee']['role']);
        $call('update', 'sst_asos', ['result' => 'inapto'], $aso['id'])->assertStatus(409);
        $call('delete', 'sst_asos', [], $aso['id'])->assertStatus(409);
        $call('update', 'sst_employee_exams', ['result' => 'alterado'], $x['id'])->assertStatus(409);
        $call('delete', 'sst_exams', [], $audio)->assertStatus(409);
        $call('delete', 'sst_employees', [], $emp)->assertStatus(409);

        // Rascunho excluído leva junto os exames lançados nele
        $draft = $call('insert', 'sst_asos', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'exam_date' => '2027-06-01'])->json('data.0.id');
        $call('insert', 'sst_employee_exams', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'exam_id' => $audio, 'aso_id' => $draft, 'performed_at' => '2027-06-01'])->assertOk();
        $call('delete', 'sst_asos', [], $draft)->assertOk();
        $this->assertSame(2, DB::table('sst_employee_exams')->where('employee_id', $emp)->count());
    }
}
