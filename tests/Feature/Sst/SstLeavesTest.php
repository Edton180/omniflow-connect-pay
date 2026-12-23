<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use App\Services\Sst\SstLeaves;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Segurança do Trabalho, fase 4b: acidente com CAT (tarefa com o prazo legal) e afastamentos. */
class SstLeavesTest extends TestCase
{
    use RefreshDatabase;

    public function test_acidente_abre_tarefa_e_afastamento_conta_dias(): void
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
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181', 'cnae' => '2511-0/00'])->json('data.0.id');
        $emp = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João Silva', 'cpf' => '52998224725', 'status' => 'active'])->assertOk()->json('data.0.id');

        // Acidente: tarefa "Emitir CAT" com prazo no primeiro dia útil seguinte (sexta → segunda)
        $friday = '2026-12-18T14:00:00-03:00';
        $acc = $call('insert', 'sst_accidents', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'occurred_at' => $friday, 'kind' => 'tipico', 'cid' => 's62.5'])->assertOk()->json('data.0.id');
        $row = DB::table('sst_accidents')->where('id', $acc)->first();
        $this->assertSame('S625', $row->cid);
        $task = DB::table('tasks')->where('id', $row->task_id)->first();
        $this->assertSame('Emitir CAT: João Silva', $task->title);
        $this->assertSame('pending', $task->status);
        $this->assertSame('2026-12-21', Carbon::parse($task->due_at, 'UTC')->setTimezone('America/Sao_Paulo')->toDateString());
        $this->assertSame('2026-12-18', SstLeaves::catDeadline(Carbon::parse($friday), true)->toDateString());

        // Feriado da empresa não conta como dia útil; corrigir a data recalcula o prazo; óbito vence no dia
        DB::table('holidays')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'date' => '2026-12-21', 'name' => 'Feriado local', 'every_year' => false, 'created_at' => now()]);
        $this->assertSame('2026-12-22', SstLeaves::catDeadline(Carbon::parse($friday), false, $t)->toDateString());
        $call('update', 'sst_accidents', ['occurred_at' => '2026-12-16T14:00:00-03:00'], $acc)->assertOk();
        $this->assertSame('2026-12-17', Carbon::parse(DB::table('tasks')->where('id', $row->task_id)->value('due_at'), 'UTC')->setTimezone('America/Sao_Paulo')->toDateString());
        $call('update', 'sst_accidents', ['death' => true], $acc)->assertOk();
        $this->assertSame('2026-12-16', Carbon::parse(DB::table('tasks')->where('id', $row->task_id)->value('due_at'), 'UTC')->setTimezone('America/Sao_Paulo')->toDateString());

        // CAT emitida conclui a tarefa e grava a data de emissão
        $call('update', 'sst_accidents', ['status' => 'issued', 'cat_number' => '2026.000123-4'], $acc)->assertOk();
        $this->assertSame('done', DB::table('tasks')->where('id', $row->task_id)->value('status'));
        $this->assertNotNull(DB::table('sst_accidents')->where('id', $acc)->value('cat_issued_at'));
        $call('update', 'sst_accidents', ['kind' => 'queda'], $acc)->assertStatus(422);
        $call('update', 'sst_accidents', ['cid' => 'abc'], $acc)->assertStatus(422);

        // Afastamento ligado ao acidente: dias contados pelo servidor (o cliente não grava)
        $leave = $call('insert', 'sst_leaves', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'accident_id' => $acc, 'reason' => 'acidente_trabalho', 'starts_on' => '2026-12-19', 'days' => 1])->assertOk()->json('data.0.id');
        $this->assertNull(DB::table('sst_leaves')->where('id', $leave)->value('days'));
        $call('update', 'sst_leaves', ['ends_on' => '2027-01-08'], $leave)->assertOk();
        $this->assertSame(21, (int) DB::table('sst_leaves')->where('id', $leave)->value('days'));
        $call('update', 'sst_leaves', ['ends_on' => '2026-12-01'], $leave)->assertStatus(422);
        $call('update', 'sst_leaves', ['reason' => 'ferias'], $leave)->assertStatus(422);

        // Em uso não exclui; excluir o acidente solta o afastamento
        $call('delete', 'sst_employees', [], $emp)->assertStatus(409);
        $call('delete', 'sst_accidents', [], $acc)->assertOk();
        $this->assertNull(DB::table('sst_leaves')->where('id', $leave)->value('accident_id'));
        $this->assertSame(1, DB::table('tasks')->where('tenant_id', $t)->count(), 'tarefa concluída fica no histórico');
    }
}
