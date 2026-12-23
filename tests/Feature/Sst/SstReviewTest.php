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

/** Segurança do Trabalho, fase 4c: revisão antes da emissão (com tarefa para o revisor) e laudo externo anexado. */
class SstReviewTest extends TestCase
{
    use RefreshDatabase;

    public function test_revisao_e_laudo_externo(): void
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
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->json('data.0.id');
        $pro = Schema::newId();
        DB::table('sst_professionals')->insert(['id' => $pro, 'tenant_id' => $t, 'name' => 'Eng. Lins', 'kind' => 'engenheiro']);
        $rev = Schema::newId();
        DB::table('sst_professionals')->insert(['id' => $rev, 'tenant_id' => $t, 'user_id' => $id, 'name' => 'Eng. Revisora', 'kind' => 'engenheiro']);

        $doc = $call('insert', 'sst_programs', ['tenant_id' => $t, 'company_id' => $company, 'kind' => 'ltcat', 'title' => 'LTCAT', 'responsible_id' => $pro])->assertOk()->json('data.0.id');

        // Mandar para revisão pede o revisor e abre uma tarefa para ele
        $call('update', 'sst_programs', ['status' => 'review'], $doc)->assertStatus(422);
        $call('update', 'sst_programs', ['status' => 'review', 'reviewer_id' => $rev], $doc)->assertOk();
        $task = DB::table('tasks')->where('id', DB::table('sst_programs')->where('id', $doc)->value('review_task_id'))->first();
        $this->assertSame('Revisar LTCAT v1: Metalúrgica', $task->title);
        $this->assertSame($id, $task->assigned_to);

        // Em revisão não muda o texto nem é excluído; devolver conclui a tarefa e guarda a observação
        $call('update', 'sst_programs', ['title' => 'Outro'], $doc)->assertStatus(409);
        $call('delete', 'sst_programs', [], $doc)->assertStatus(409);
        $call('update', 'sst_programs', ['status' => 'draft', 'review_note' => 'Faltou a medição de calor.'], $doc)->assertOk();
        $row = DB::table('sst_programs')->where('id', $doc)->first();
        $this->assertSame('draft', $row->status);
        $this->assertNotNull($row->reviewed_at);
        $this->assertSame('done', DB::table('tasks')->where('id', $task->id)->value('status'));

        // Nova revisão: outro membro da equipe não decide no lugar do revisor
        $call('update', 'sst_programs', ['status' => 'review'], $doc)->assertOk();
        $other = Schema::newId();
        DB::table('users')->insert(['id' => $other, 'name' => 'Outro', 'email' => 'outro@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $other, 'tenant_id' => $t, 'full_name' => 'Outro']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $other, 'tenant_id' => $t, 'role' => 'agent']);
        $this->actingAs(User::findOrFail($other))->postJson('/api/data', ['table' => 'sst_programs', 'op' => 'update', 'select' => '*', 'values' => ['status' => 'issued'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $doc]]])->assertStatus(403);

        // Aprovada pelo revisor: emite com código de autenticidade
        $call('update', 'sst_programs', ['status' => 'issued'], $doc)->assertOk();
        $row = DB::table('sst_programs')->where('id', $doc)->first();
        $this->assertSame('issued', $row->status);
        $this->assertNotNull($row->auth_code);
        $this->assertSame(0, DB::table('tasks')->where('tenant_id', $t)->where('status', '!=', 'done')->count());

        // Laudo externo: só emite com o PDF anexado, e o anexo precisa ser um endereço válido
        $ext = $call('insert', 'sst_programs', ['tenant_id' => $t, 'company_id' => $company, 'kind' => 'ltcat', 'title' => 'LTCAT de outro prestador', 'responsible_id' => $pro, 'external' => true])->assertOk()->json('data.0.id');
        $call('update', 'sst_programs', ['status' => 'issued'], $ext)->assertStatus(422);
        $call('update', 'sst_programs', ['attachment_url' => 'javascript:alert(1)'], $ext)->assertStatus(422);
        $call('update', 'sst_programs', ['attachment_url' => '/storage/sst/laudo.pdf'], $ext)->assertOk();
        $call('update', 'sst_programs', ['status' => 'issued', 'valid_until' => '2027-06-30'], $ext)->assertOk();
        $this->assertSame('issued', DB::table('sst_programs')->where('id', $ext)->value('status'));

        // Revisor em uso não é excluído
        $this->assertTrue(DB::table('sst_programs')->where('reviewer_id', $rev)->exists());
    }
}
