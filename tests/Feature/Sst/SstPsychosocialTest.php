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

/** Segurança do Trabalho, fase 7: avaliação psicossocial anônima, resultado por setor e plano no PGR. */
class SstPsychosocialTest extends TestCase
{
    use RefreshDatabase;

    public function test_avaliacao_psicossocial_anonima_por_setor_e_pgr(): void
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
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $admin)->postJson('/api/functions/sst-psy', $body);
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');
        $other = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Outra', 'document' => '11444777000161'])->assertOk()->json('data.0.id');
        $prod = $call('insert', 'sst_sectors', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Produção'])->assertOk()->json('data.0.id');
        $adm = $call('insert', 'sst_sectors', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Administrativo'])->assertOk()->json('data.0.id');
        $foreign = $call('insert', 'sst_sectors', ['tenant_id' => $t, 'company_id' => $other, 'name' => 'Fora'])->assertOk()->json('data.0.id');

        $questions = [
            ['id' => 'd1', 'dimension' => 'Demandas', 'text' => 'Você precisa trabalhar muito rápido?', 'weight' => 2],
            ['id' => 'd2', 'dimension' => 'Demandas', 'text' => 'Seu trabalho acumula?'],
            ['id' => 'a1', 'dimension' => 'Apoio da chefia', 'text' => 'Sua chefia ajuda quando precisa?', 'reverse' => true, 'weight' => 9],
        ];
        // Só administradores e gerentes; setor de outra empresa recusado; perguntas normalizadas
        $call('insert', 'sst_psy_surveys', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'X', 'questions' => $questions], null, $agent)->assertStatus(403);
        $call('insert', 'sst_psy_surveys', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'X', 'questions' => $questions, 'sector_ids' => [$foreign]])->assertStatus(422);
        $call('insert', 'sst_psy_surveys', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'X', 'questions' => [['text' => 'Sem fator']]])->assertStatus(422);
        $sid = $call('insert', 'sst_psy_surveys', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'Pesquisa 2026', 'instrument' => 'custom',
            'questions' => $questions, 'sector_ids' => [$prod, $adm], 'min_group' => 1, 'token' => 'hack', 'response_count' => 99])->assertOk()->json('data.0.id');
        $s = DB::table('sst_psy_surveys')->where('id', $sid)->first();
        $this->assertNull($s->token);
        $this->assertSame(0, (int) $s->response_count);
        $this->assertSame(3, (int) $s->min_group); // mínimo de 3 para ninguém ser identificado
        $this->assertEquals(3.0, json_decode($s->questions, true)[2]['weight']);

        // Rascunho não abre ao público; abrir gera o link
        $this->getJson('/api/psicossocial/'.str_repeat('a', 32))->assertStatus(404);
        $call('update', 'sst_psy_surveys', ['status' => 'open'], $sid)->assertOk();
        $token = DB::table('sst_psy_surveys')->where('id', $sid)->value('token');
        $this->assertSame(32, strlen($token));
        $form = $this->getJson('/api/psicossocial/'.$token)->assertOk()->json();
        $this->assertCount(2, $form['sectors']);
        $this->assertArrayNotHasKey('dimension', $form['questions'][0]); // o público não vê fator nem peso
        $this->postJson('/api/psicossocial/'.$token, ['answers' => ['d1' => 5, 'd2' => 5, 'a1' => 1]])->assertStatus(422); // setor obrigatório
        $this->postJson('/api/psicossocial/'.$token, ['sector_id' => $prod, 'answers' => ['d1' => 5, 'd2' => 5]])->assertStatus(422); // todas as perguntas
        $this->postJson('/api/psicossocial/'.$token, ['sector_id' => $foreign, 'answers' => ['d1' => 5, 'd2' => 5, 'a1' => 1]])->assertStatus(422);
        foreach ([[5, 5, 1], [4, 5, 2], [5, 4, 1]] as [$x, $y, $z]) {
            $this->postJson('/api/psicossocial/'.$token, ['sector_id' => $prod, 'answers' => ['d1' => $x, 'd2' => $y, 'a1' => $z], 'channel' => 'qr'])->assertOk();
        }
        // Resposta guarda só setor e dia
        $resp = DB::table('sst_psy_responses')->where('survey_id', $sid)->first();
        $this->assertSame(['id', 'tenant_id', 'survey_id', 'sector_id', 'channel', 'answers', 'answered_on'], array_keys((array) $resp));
        $this->assertSame([], $call('select', 'sst_psy_responses')->json('data') ?? []); // respostas não saem pela API de dados
        // Perguntas travam depois da primeira resposta; não exclui
        $call('update', 'sst_psy_surveys', ['questions' => [$questions[0]]], $sid)->assertStatus(422);
        $call('delete', 'sst_psy_surveys', [], $sid)->assertStatus(422);

        // Papel: 2 respostas no Administrativo (abaixo do mínimo: setor oculto)
        $fn(['id' => $sid, 'action' => 'add', 'rows' => [['sector_id' => $adm, 'answers' => ['d1' => 1, 'd2' => 1, 'a1' => 5]], ['sector_id' => $adm, 'answers' => ['d1' => 2, 'd2' => 1, 'a1' => 5]]]])->assertOk()->assertJsonPath('added', 2);
        $fn(['id' => $sid, 'action' => 'add', 'rows' => [['sector_id' => $adm, 'answers' => ['d1' => 9]]]])->assertStatus(422);
        $fn(['id' => $sid, 'action' => 'results'], $agent)->assertStatus(404);
        $r = $fn(['id' => $sid, 'action' => 'results'])->assertOk()->json('results');
        $this->assertSame(5, $r['total']);
        $byName = array_column($r['sectors'], null, 'name');
        $this->assertTrue($byName['Administrativo']['hidden']);
        $this->assertNull($byName['Administrativo']['scores']);
        $this->assertFalse($byName['Produção']['hidden']);
        // Produção, Demandas: (d1 peso 2: 100,75,100) + (d2: 100,100,75) => (550+275)/9 = 91.7
        $this->assertEquals(91.7, $byName['Produção']['scores']['Demandas']);
        // Apoio invertido: 1 => 100, 2 => 75, 1 => 100
        $this->assertEquals(91.7, $byName['Produção']['scores']['Apoio da chefia']);
        $this->assertNotNull($r['overall']);

        // PGR: fatores em atenção viram risco, ação e tarefa; repetir não duplica
        $out = $fn(['id' => $sid, 'action' => 'to_pgr'])->assertOk()->json();
        $this->assertSame(2, $out['risks']);
        $this->assertSame(2, $out['actions']);
        $risk = DB::table('sst_risks')->where('psy_survey_id', $sid)->first();
        $this->assertSame('psicossocial', $risk->hazard_type);
        $this->assertSame($prod, $risk->sector_id);
        $this->assertSame('Alto', $risk->level);
        $act = DB::table('sst_actions')->where('psy_survey_id', $sid)->first();
        $this->assertTrue(DB::table('tasks')->where('id', $act->task_id)->exists());
        $this->assertSame(0, $fn(['id' => $sid, 'action' => 'to_pgr'])->json('risks'));

        // Convite: sem canal conectado avisa; IA sem provedor avisa
        $fn(['id' => $sid, 'action' => 'invite', 'channel' => 'whatsapp'])->assertStatus(422);
        $fn(['id' => $sid, 'action' => 'analyze'])->assertStatus(422);

        // Encerrada: link deixa de aceitar
        $call('update', 'sst_psy_surveys', ['status' => 'closed'], $sid)->assertOk();
        $this->postJson('/api/psicossocial/'.$token, ['sector_id' => $prod, 'answers' => ['d1' => 1, 'd2' => 1, 'a1' => 5]])->assertStatus(410);
        $call('update', 'sst_psy_surveys', ['status' => 'draft'], $sid)->assertStatus(422);

        // Comparação com a anterior e exclusão de rascunho sem respostas
        $call('insert', 'sst_psy_surveys', ['tenant_id' => $t, 'company_id' => $other, 'title' => 'Y', 'questions' => $questions, 'previous_id' => $sid])->assertStatus(422);
        $new = $call('insert', 'sst_psy_surveys', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'Pesquisa 2027', 'questions' => $questions, 'previous_id' => $sid])->assertOk()->json('data.0.id');
        $r2 = $fn(['id' => $new, 'action' => 'results'])->assertOk()->json('results');
        $this->assertSame($r['overall'], $r2['previous']);
        $call('delete', 'sst_psy_surveys', [], $new)->assertOk();
        $call('delete', 'sst_companies', [], $company)->assertStatus(409);
    }
}
