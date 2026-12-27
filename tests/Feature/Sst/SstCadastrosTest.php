<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use App\Services\Sst\SstRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Segurança do Trabalho, fase 1: cadastros com documento válido, vínculos na mesma empresa e exclusão protegida. */
class SstCadastrosTest extends TestCase
{
    use RefreshDatabase;

    private function tenant(string $name): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => $name, 'slug' => strtolower($name), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $tenant, string $name, string $role = 'agent'): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function insert(User $u, string $table, array $values)
    {
        return $this->actingAs($u)->postJson('/api/data', ['table' => $table, 'op' => 'insert', 'values' => $values, 'select' => 'id']);
    }

    public function test_documentos_sao_validados_e_gravados_so_com_numeros(): void
    {
        $this->assertTrue(SstRules::validCpf('52998224725'));
        $this->assertFalse(SstRules::validCpf('52998224724'));
        $this->assertFalse(SstRules::validCpf('11111111111'));
        $this->assertTrue(SstRules::validCnpj('11222333000181'));
        $this->assertFalse(SstRules::validCnpj('11222333000180'));
        // CNPJ alfanumérico (exemplo da Receita: 12.ABC.345/01DE-35)
        $this->assertTrue(SstRules::validCnpj('12ABC34501DE35'));
        $this->assertFalse(SstRules::validCnpj('12ABC34501DE36'));

        $t = $this->tenant('Clinica');
        $u = $this->user($t, 'Tecnico');
        $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'Errada', 'document' => '11.222.333/0001-80'])->assertStatus(422);
        $company = $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11.222.333/0001-81'])->assertOk()->json('data.0.id');
        $this->assertSame('11222333000181', DB::table('sst_companies')->where('id', $company)->value('document'));

        $this->insert($u, 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João', 'cpf' => '529.982.247-24'])->assertStatus(422);
        $this->insert($u, 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João', 'cpf' => '529.982.247-25'])->assertOk();
        $this->assertSame('52998224725', DB::table('sst_employees')->value('cpf'));
    }

    public function test_vinculos_so_dentro_da_mesma_empresa_e_da_mesma_clinica(): void
    {
        $t = $this->tenant('Clinica');
        $other = $this->tenant('Outra');
        $u = $this->user($t, 'Tecnico');
        $a = $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'A', 'document' => '11222333000181'])->json('data.0.id');
        $b = $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'B', 'doc_type' => 'cpf', 'document' => '52998224725'])->json('data.0.id');
        $sectorB = $this->insert($u, 'sst_sectors', ['tenant_id' => $t, 'company_id' => $b, 'name' => 'Solda'])->assertOk()->json('data.0.id');

        // Setor da empresa B não serve para funcionário da empresa A
        $this->insert($u, 'sst_employees', ['tenant_id' => $t, 'company_id' => $a, 'sector_id' => $sectorB, 'name' => 'Ana', 'cpf' => '52998224725'])->assertStatus(422);

        // Trocar só a empresa não deixa o funcionário com o setor da empresa antiga
        $emp = $this->insert($u, 'sst_employees', ['tenant_id' => $t, 'company_id' => $b, 'sector_id' => $sectorB, 'name' => 'Bia', 'cpf' => '52998224725'])->assertOk()->json('data.0.id');
        $this->actingAs($u)->postJson('/api/data', ['table' => 'sst_employees', 'op' => 'update', 'values' => ['company_id' => $a],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $emp]]])->assertStatus(422);
        $this->assertSame($b, DB::table('sst_employees')->where('id', $emp)->value('company_id'));

        // CNPJ alfanumérico é aceito e gravado em maiúsculas, sem pontuação
        $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'C', 'document' => '12.abc.345/01de-35'])->assertOk();
        $this->assertTrue(DB::table('sst_companies')->where('document', '12ABC34501DE35')->exists());

        // Empresa de outra clínica não pode ser usada
        $foreign = Schema::newId();
        DB::table('sst_companies')->insert(['id' => $foreign, 'tenant_id' => $other, 'name' => 'X', 'document' => '11222333000181']);
        $this->insert($u, 'sst_sectors', ['tenant_id' => $t, 'company_id' => $foreign, 'name' => 'Pintura'])->assertStatus(422);
    }

    public function test_cadastro_em_uso_nao_e_excluido_e_profissional_so_admin_grava(): void
    {
        $t = $this->tenant('Clinica');
        $u = $this->user($t, 'Tecnico');
        $admin = $this->user($t, 'Chefe', 'tenant_admin');
        $company = $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'A', 'document' => '11222333000181'])->json('data.0.id');
        $role = $this->insert($u, 'sst_roles', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Soldador', 'cbo' => '7243-15'])->json('data.0.id');
        $this->assertSame('724315', DB::table('sst_roles')->where('id', $role)->value('cbo'));
        $this->insert($u, 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'role_id' => $role, 'name' => 'Ana', 'cpf' => '52998224725'])->assertOk();

        $this->actingAs($u)->postJson('/api/data', ['table' => 'sst_roles', 'op' => 'delete', 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $role]]])->assertStatus(409);
        $this->assertTrue(DB::table('sst_roles')->where('id', $role)->exists());

        $this->insert($u, 'sst_professionals', ['tenant_id' => $t, 'name' => 'Dra. Lia', 'kind' => 'medico'])->assertStatus(403);
        $this->insert($admin, 'sst_professionals', ['tenant_id' => $t, 'name' => 'Dra. Lia', 'kind' => 'medico', 'council' => 'CRM', 'council_number' => '12345', 'council_state' => 'PA'])->assertOk();

        // Login do profissional: só alguém da própria equipe
        $other = $this->user($this->tenant('Outra'), 'Estranho');
        $this->insert($admin, 'sst_professionals', ['tenant_id' => $t, 'name' => 'Eng. Rui', 'kind' => 'engenheiro', 'user_id' => $other->id])->assertStatus(422);
        $pro = $this->insert($admin, 'sst_professionals', ['tenant_id' => $t, 'name' => 'Téc. Rui', 'kind' => 'tecnico', 'user_id' => $u->id])->assertOk()->json('data.0.id');
        $this->assertSame($u->id, DB::table('sst_professionals')->where('id', $pro)->value('user_id'));
        $this->actingAs($admin)->postJson('/api/data', ['table' => 'sst_professionals', 'op' => 'update', 'values' => ['user_id' => $other->id], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $pro]]])->assertStatus(422);
    }

    public function test_historico_de_lotacao_e_empresa_contratante(): void
    {
        $t = $this->tenant('Clinica');
        $u = $this->user($t, 'Tecnico');
        $up = fn (string $table, string $id, array $values) => $this->actingAs($u)->postJson('/api/data', ['table' => $table, 'op' => 'update', 'values' => $values,
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $id]]]);
        $a = $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'A', 'group_name' => 'Grupo Norte', 'document' => '11222333000181'])->json('data.0.id');
        $b = $this->insert($u, 'sst_companies', ['tenant_id' => $t, 'name' => 'B', 'doc_type' => 'cpf', 'document' => '52998224725', 'contractor_company_id' => $a])->assertOk()->json('data.0.id');
        $up('sst_companies', $a, ['contractor_company_id' => $a])->assertStatus(422);
        // Contratante com terceirizada vinculada não é excluída
        $this->actingAs($u)->postJson('/api/data', ['table' => 'sst_companies', 'op' => 'delete', 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $a]]])->assertStatus(409);

        $r1 = $this->insert($u, 'sst_roles', ['tenant_id' => $t, 'company_id' => $b, 'name' => 'Ajudante'])->json('data.0.id');
        $r2 = $this->insert($u, 'sst_roles', ['tenant_id' => $t, 'company_id' => $b, 'name' => 'Soldador'])->json('data.0.id');
        $emp = $this->insert($u, 'sst_employees', ['tenant_id' => $t, 'company_id' => $b, 'role_id' => $r1, 'name' => 'Ana', 'cpf' => '52998224725', 'admission_date' => '2024-01-02'])->json('data.0.id');
        $h = DB::table('sst_employee_history')->where('employee_id', $emp)->get();
        $this->assertCount(1, $h);
        $this->assertSame('2024-01-02', substr((string) $h[0]->started_at, 0, 10));

        $up('sst_employees', $emp, ['phone' => '91999990000'])->assertOk();
        $this->assertSame(1, DB::table('sst_employee_history')->where('employee_id', $emp)->count());
        $up('sst_employees', $emp, ['role_id' => $r2])->assertOk();
        $h = DB::table('sst_employee_history')->where('employee_id', $emp)->orderBy('started_at')->get();
        $this->assertCount(2, $h);
        $this->assertNotNull($h[0]->ended_at);
        $this->assertSame($r2, DB::table('sst_employee_history')->where('employee_id', $emp)->whereNull('ended_at')->value('role_id'));

        // Cargo que está no histórico não é excluído; a tela não grava histórico
        $this->actingAs($u)->postJson('/api/data', ['table' => 'sst_roles', 'op' => 'delete', 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $r1]]])->assertStatus(409);
        $this->insert($u, 'sst_employee_history', ['tenant_id' => $t, 'employee_id' => $emp, 'company_id' => $b, 'started_at' => '2020-01-01'])->assertStatus(403);
    }
}
