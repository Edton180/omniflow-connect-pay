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

/** Segurança do Trabalho, fase 2a: matriz de risco, nota e nível calculados pelo servidor e plano de ação ligado às Tarefas. */
class SstRisksTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private User $admin;

    private User $agent;

    private string $company;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = $this->user('Admin', 'tenant_admin');
        $this->agent = $this->user('Tecnico', 'agent');
        $this->company = $this->call_('insert', 'sst_companies', ['tenant_id' => $this->tenant, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');
    }

    private function user(string $name, string $role): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function call_(string $op, string $table, array $values = [], ?string $id = null, ?User $as = null)
    {
        $body = ['table' => $table, 'op' => $op, 'select' => '*'];
        if ($values) {
            $body['values'] = $values;
        }
        if ($id) {
            $body['filters'] = [['column' => 'id', 'op' => 'eq', 'value' => $id]];
        }

        return $this->actingAs($as ?? $this->admin)->postJson('/api/data', $body);
    }

    private function matrix(array $extra = []): array
    {
        return array_merge([
            'tenant_id' => $this->tenant, 'name' => '3 × 3',
            'probability_labels' => ['Baixa', 'Média', 'Alta'],
            'severity_labels' => ['Leve', 'Moderada', 'Grave'],
            'formula' => 'multiply',
            'bands' => [['max' => 2, 'label' => 'Baixo', 'color' => '#16a34a'], ['max' => 4, 'label' => 'Médio', 'color' => '#eab308'], ['max' => 9, 'label' => 'Alto', 'color' => '#dc2626']],
        ], $extra);
    }

    public function test_nivel_pela_matriz_padrao_embutida_e_pela_matriz_da_clinica(): void
    {
        // Sem matriz cadastrada: 5 × 5, P × S
        $r = $this->call_('insert', 'sst_risks', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'hazard_type' => 'fisico', 'hazard' => 'Ruído', 'probability' => 4, 'severity' => 4, 'score' => 1, 'level' => 'Baixo'], null, $this->agent)->assertOk()->json('data.0');
        $this->assertSame(16, $r['score']);
        $this->assertSame('Alto', $r['level']);
        $this->assertNull($r['matrix_id']);
        $this->call_('insert', 'sst_risks', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'hazard_type' => 'fisico', 'hazard' => 'Calor', 'probability' => 6, 'severity' => 1], null, $this->agent)->assertStatus(422);
        $this->call_('insert', 'sst_risks', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'hazard_type' => 'xyz', 'hazard' => 'Calor'], null, $this->agent)->assertStatus(422);

        // Só o administrador configura matriz; matriz mal feita é recusada
        $this->call_('insert', 'sst_risk_matrices', $this->matrix(), null, $this->agent)->assertStatus(403);
        $this->call_('insert', 'sst_risk_matrices', $this->matrix(['bands' => [['max' => 4, 'label' => 'Baixo', 'color' => '#16a34a']]]))->assertStatus(422);
        $this->call_('insert', 'sst_risk_matrices', $this->matrix(['severity_labels' => ['Só uma']]))->assertStatus(422);
        $m = $this->call_('insert', 'sst_risk_matrices', $this->matrix(['is_default' => true]))->assertOk()->json('data.0.id');

        // Risco novo usa a padrão da clínica e guarda qual matriz usou
        $r2 = $this->call_('insert', 'sst_risks', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'hazard_type' => 'quimico', 'hazard' => 'Fumos metálicos', 'probability' => 2, 'severity' => 3], null, $this->agent)->assertOk()->json('data.0');
        $this->assertSame($m, $r2['matrix_id']);
        $this->assertSame(6, $r2['score']);
        $this->assertSame('Alto', $r2['level']);
        $this->assertSame('#dc2626', $r2['level_color']);
        // O risco antigo continua na matriz em que foi avaliado
        $this->assertSame(16, (int) DB::table('sst_risks')->where('id', $r['id'])->value('score'));

        // Nota não é gravada pela tela
        $this->call_('update', 'sst_risks', ['score' => 1, 'level' => 'Baixo'], $r2['id'], $this->agent)->assertOk();
        $this->assertSame('Alto', DB::table('sst_risks')->where('id', $r2['id'])->value('level'));

        // Mudar as faixas da matriz recalcula os riscos avaliados nela
        $this->call_('update', 'sst_risk_matrices', ['bands' => [['max' => 6, 'label' => 'Tolerável', 'color' => '#16a34a'], ['max' => 9, 'label' => 'Intolerável', 'color' => '#dc2626']]], $m)->assertOk();
        $this->assertSame('Tolerável', DB::table('sst_risks')->where('id', $r2['id'])->value('level'));

        // Só uma matriz padrão; matriz em uso não é excluída
        $m2 = $this->call_('insert', 'sst_risk_matrices', $this->matrix(['name' => 'Outra', 'is_default' => true]))->assertOk()->json('data.0.id');
        $this->assertFalse((bool) DB::table('sst_risk_matrices')->where('id', $m)->value('is_default'));
        $this->call_('delete', 'sst_risk_matrices', [], $m)->assertStatus(409);
        $this->call_('delete', 'sst_risk_matrices', [], $m2)->assertOk();
    }

    public function test_plano_de_acao_acompanha_a_tarefa(): void
    {
        $risk = $this->call_('insert', 'sst_risks', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'hazard_type' => 'acidente', 'hazard' => 'Prensa sem proteção', 'probability' => 3, 'severity' => 5], null, $this->agent)->json('data.0.id');
        $task = $this->call_('insert', 'tasks', ['tenant_id' => $this->tenant, 'title' => 'Instalar proteção na prensa', 'status' => 'pending'], null, $this->agent)->assertOk()->json('data.0.id');
        $action = $this->call_('insert', 'sst_actions', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'risk_id' => $risk, 'title' => 'Instalar proteção na prensa', 'control' => 'engenharia', 'task_id' => $task], null, $this->agent)->assertOk()->json('data.0.id');
        $this->call_('insert', 'sst_actions', ['tenant_id' => $this->tenant, 'company_id' => $this->company, 'title' => 'X', 'status' => 'feito'], null, $this->agent)->assertStatus(422);

        // Concluir a tarefa conclui a ação
        $this->call_('update', 'tasks', ['status' => 'done', 'completed_at' => now()->toIso8601String()], $task, $this->agent)->assertOk();
        $this->assertSame('done', DB::table('sst_actions')->where('id', $action)->value('status'));
        $this->assertNotNull(DB::table('sst_actions')->where('id', $action)->value('completed_at'));

        // Reabrir a ação reabre a tarefa
        $this->call_('update', 'sst_actions', ['status' => 'doing'], $action, $this->agent)->assertOk();
        $this->assertSame('pending', DB::table('tasks')->where('id', $task)->value('status'));
        $this->assertNull(DB::table('sst_actions')->where('id', $action)->value('completed_at'));

        // Cancelar a ação não reabre a tarefa concluída
        $this->call_('update', 'tasks', ['status' => 'done'], $task, $this->agent)->assertOk();
        $this->call_('update', 'sst_actions', ['status' => 'canceled'], $action, $this->agent)->assertOk();
        $this->assertSame('done', DB::table('tasks')->where('id', $task)->value('status'));

        // Tarefa de outra conta não pode ser ligada
        $other = Schema::newId();
        DB::table('tenants')->insert(['id' => $other, 'name' => 'Outra', 'slug' => 'outra', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $foreign = Schema::newId();
        DB::table('tasks')->insert(['id' => $foreign, 'tenant_id' => $other, 'title' => 'Alheia', 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
        $this->call_('update', 'sst_actions', ['task_id' => $foreign], $action, $this->agent)->assertStatus(422);

        // Risco com ação não é excluído
        $this->call_('delete', 'sst_risks', [], $risk, $this->agent)->assertStatus(409);
    }
}
