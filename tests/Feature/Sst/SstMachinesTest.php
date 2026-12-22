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

/** Segurança do Trabalho, fase 2c: máquinas (NR-12), não conformidades e o plano de ação. */
class SstMachinesTest extends TestCase
{
    use RefreshDatabase;

    public function test_nao_conformidade_deixa_maquina_pendente_e_acao_concluida_corrige(): void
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
        $status = fn ($m) => DB::table('sst_machines')->where('id', $m)->value('status');

        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->json('data.0.id');
        $other = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Outra', 'document' => '11444777000161'])->json('data.0.id');
        $machine = $call('insert', 'sst_machines', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Prensa excêntrica', 'status' => 'pending'])->assertOk()->json('data.0.id');
        $this->assertSame('adequate', $status($machine));

        // Assunto fora da NR-12 e máquina de outra empresa são recusados
        $call('insert', 'sst_machine_findings', ['tenant_id' => $t, 'company_id' => $company, 'machine_id' => $machine, 'topic' => 'xyz', 'description' => 'x'])->assertStatus(422);
        $call('insert', 'sst_machine_findings', ['tenant_id' => $t, 'company_id' => $other, 'machine_id' => $machine, 'topic' => 'protecoes', 'description' => 'x'])->assertStatus(422);

        $finding = $call('insert', 'sst_machine_findings', ['tenant_id' => $t, 'company_id' => $company, 'machine_id' => $machine, 'topic' => 'protecoes', 'description' => 'Zona de prensagem sem proteção', 'severity' => 'high'])->assertOk()->json('data.0.id');
        $this->assertSame('pending', $status($machine));

        // A ação do plano corrige a não conformidade quando concluída, e reabre se a ação reabrir
        $action = $call('insert', 'sst_actions', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'Instalar cortina de luz'])->json('data.0.id');
        $call('update', 'sst_machine_findings', ['action_id' => $action], $finding)->assertOk();
        $call('update', 'sst_actions', ['status' => 'done'], $action)->assertOk();
        $this->assertSame('fixed', DB::table('sst_machine_findings')->where('id', $finding)->value('status'));
        $this->assertSame('adequate', $status($machine));
        $call('update', 'sst_actions', ['status' => 'doing'], $action)->assertOk();
        $this->assertSame('open', DB::table('sst_machine_findings')->where('id', $finding)->value('status'));
        $this->assertSame('pending', $status($machine));

        // Interditada fica interditada até liberar; liberar volta para a situação calculada
        $call('update', 'sst_machines', ['status' => 'blocked'], $machine)->assertOk();
        $call('update', 'sst_machine_findings', ['status' => 'fixed'], $finding)->assertOk();
        $this->assertSame('blocked', $status($machine));
        $call('update', 'sst_machines', ['status' => 'adequate'], $machine)->assertOk();
        $this->assertSame('adequate', $status($machine));

        // Em uso não exclui
        $call('delete', 'sst_machines', [], $machine)->assertStatus(409);
        $call('delete', 'sst_actions', [], $action)->assertStatus(409);
        $call('delete', 'sst_machine_findings', [], $finding)->assertOk();
        $call('delete', 'sst_machines', [], $machine)->assertOk();
    }
}
