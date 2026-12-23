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

/** Segurança do Trabalho, fase 6c: inspeções com checklist, investigação de acidente e canal de denúncias anônimo. */
class SstInspectionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_inspecao_investigacao_e_canal_de_denuncias(): void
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
        $admin = $make('adm@teste.dev', 'admin');
        $agent = $make('agente@teste.dev', 'agent');
        $call = function (string $op, string $table, array $values = [], ?string $rid = null, ?User $as = null) use ($admin) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($as ?? $admin)->postJson('/api/data', $body);
        };
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');

        // Checklist e inspeção: itens normalizados, conclusão exige todos respondidos
        $call('insert', 'sst_checklists', ['tenant_id' => $t, 'name' => 'Vazio', 'items' => [['text' => ' ']]])->assertStatus(422);
        $list = $call('insert', 'sst_checklists', ['tenant_id' => $t, 'name' => 'Inspeção geral', 'items' => [['section' => 'Extintores', 'text' => 'Extintores sinalizados'], ['text' => 'Saídas desobstruídas'], ['text' => 'Proteção do torno']]])->assertOk()->json('data.0');
        $items = is_string($list['items']) ? json_decode($list['items'], true) : $list['items'];
        $this->assertCount(3, $items);
        $answers = array_map(fn ($i) => $i + ['answer' => null], $items);
        $insp = $call('insert', 'sst_inspections', ['tenant_id' => $t, 'company_id' => $company, 'checklist_id' => $list['id'], 'title' => 'Inspeção mensal', 'place' => 'Usinagem', 'answers' => $answers, 'client_uid' => 'abc123'])->assertOk()->json('data.0.id');
        $call('insert', 'sst_inspections', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'Repetida', 'answers' => $answers, 'client_uid' => 'abc123'])->assertStatus(409);
        $call('update', 'sst_inspections', ['status' => 'done'], $insp)->assertStatus(422);
        $answers[0]['answer'] = 'ok';
        $answers[1]['answer'] = 'nok';
        $answers[1]['note'] = 'Caixas na rota de fuga';
        $answers[1]['photos'] = ['/files/sst-docs/x.jpg', 'javascript:alert(1)'];
        $answers[2]['answer'] = 'nok';
        $answers[2]['action'] = false;
        $call('update', 'sst_inspections', ['answers' => $answers, 'status' => 'done'], $insp)->assertOk();
        $row = DB::table('sst_inspections')->where('id', $insp)->first();
        $this->assertSame(1, (int) $row->ok_count);
        $this->assertSame(2, (int) $row->nok_count);
        $this->assertEquals(33.3, (float) $row->score);
        $this->assertSame(['/files/sst-docs/x.jpg'], json_decode($row->answers, true)[1]['photos']);
        $action = DB::table('sst_actions')->where('inspection_id', $insp)->get();
        $this->assertCount(1, $action); // o item sem "gerar ação" não vira ação
        $this->assertStringContainsString('Saídas desobstruídas', $action[0]->title);
        $this->assertTrue(DB::table('tasks')->where('id', $action[0]->task_id)->exists());
        $call('update', 'sst_inspections', ['notes' => 'x'], $insp)->assertStatus(422);
        $call('delete', 'sst_inspections', [], $insp)->assertStatus(422);

        // Investigação de acidente: conclusão exige causa raiz
        $emp = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Ana', 'cpf' => '52998224725', 'status' => 'active'])->assertOk()->json('data.0.id');
        $acc = $call('insert', 'sst_accidents', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'occurred_at' => now()->subDay()->toDateTimeString(), 'kind' => 'tipico', 'description' => 'Corte'])->assertOk()->json('data.0.id');
        $call('update', 'sst_accidents', ['investigation' => ['team' => 'Téc. e CIPA', 'whys' => ['Peça solta', '', 'Sem fixação']], 'investigation_status' => 'done'], $acc)->assertStatus(422);
        $call('update', 'sst_accidents', ['investigation' => ['team' => 'Téc. e CIPA', 'whys' => ['Peça solta', '', 'Sem fixação'], 'root_cause' => 'Falta de procedimento'], 'investigation_status' => 'done'], $acc)->assertOk();
        $a = DB::table('sst_accidents')->where('id', $acc)->first();
        $this->assertNotNull($a->investigated_at);
        $this->assertSame(['Peça solta', 'Sem fixação'], json_decode($a->investigation, true)['whys']);
        $call('insert', 'sst_actions', ['tenant_id' => $t, 'company_id' => $company, 'accident_id' => $acc, 'title' => 'Criar procedimento'])->assertOk();

        // Canal de denúncias: link gerado no servidor, denúncia só pelo link, sem identificar quem denunciou
        $call('update', 'sst_companies', ['report_key' => 'eu-escolho'], $company)->assertOk();
        $key = DB::table('sst_companies')->where('id', $company)->value('report_key');
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9]{32}$/', $key);
        $this->getJson("/api/denuncia/$key")->assertOk()->assertJsonPath('company', 'Metalúrgica')->assertJsonMissingPath('_company');
        $this->getJson('/api/denuncia/'.str_repeat('A', 32))->assertStatus(404);
        $this->postJson("/api/denuncia/$key", ['category' => 'assedio_moral', 'description' => 'curto'])->assertStatus(422);
        $sent = $this->postJson("/api/denuncia/$key", ['category' => 'assedio_moral', 'description' => 'O supervisor grita com a equipe todos os dias.', 'place' => 'Usinagem'])->assertOk()->json();
        $report = DB::table('sst_reports')->where('protocol', $sent['protocol'])->first();
        $this->assertNotSame($sent['secret'], $report->secret_hash);
        $this->assertSame(1, DB::table('sst_report_events')->where('report_id', $report->id)->where('kind', 'received')->whereNull('user_id')->count());
        $this->assertTrue(DB::table('tasks')->where('tenant_id', $t)->where('title', 'like', 'Nova denúncia%')->where('description', 'not like', '%supervisor%')->exists());
        $this->postJson('/api/denuncia/acompanhar', ['protocol' => $sent['protocol'], 'secret' => 'ERRADA12'])->assertStatus(404);
        $this->postJson('/api/denuncia/acompanhar', ['protocol' => strtolower($sent['protocol']), 'secret' => strtolower($sent['secret'])])->assertOk()->assertJsonPath('status', 'received');

        $call('insert', 'sst_reports', ['tenant_id' => $t, 'company_id' => $company, 'protocol' => 'X', 'secret_hash' => 'x', 'category' => 'outro', 'description' => 'x'])->assertStatus(403);
        $call('select', 'sst_reports', [], null, $agent)->assertOk()->assertJsonCount(0, 'data'); // atendente não vê denúncias
        $call('update', 'sst_reports', ['status' => 'investigating', 'description' => 'trocado'], $report->id)->assertOk();
        $call('update', 'sst_reports', ['status' => 'closed', 'public_reply' => 'Apurado e tratado com o RH.'], $report->id)->assertOk();
        $r = DB::table('sst_reports')->where('id', $report->id)->first();
        $this->assertStringContainsString('supervisor', $r->description);
        $this->assertNotNull($r->closed_at);
        $this->assertSame(['received', 'status', 'status', 'reply'], DB::table('sst_report_events')->where('report_id', $report->id)->orderBy('created_at')->orderByRaw("FIELD(kind, 'received', 'status', 'reply')")->pluck('kind')->all());
        $note = $call('insert', 'sst_report_events', ['tenant_id' => $t, 'report_id' => $report->id, 'kind' => 'note', 'body' => 'Conversei com o RH', 'user_id' => Schema::newId()])->assertOk()->json('data.0');
        $this->assertSame($admin->id, $note['user_id']);
        $call('insert', 'sst_report_events', ['tenant_id' => $t, 'report_id' => $report->id, 'kind' => 'status', 'body' => 'closed'])->assertStatus(422);
        $call('update', 'sst_report_events', ['body' => 'apagado'], $note['id'])->assertStatus(403);
        $call('delete', 'sst_reports', [], $report->id)->assertStatus(403);
        $this->postJson('/api/denuncia/acompanhar', ['protocol' => $sent['protocol'], 'secret' => $sent['secret']])->assertOk()->assertJsonPath('status', 'closed')->assertJsonPath('reply', 'Apurado e tratado com o RH.');
    }
}
