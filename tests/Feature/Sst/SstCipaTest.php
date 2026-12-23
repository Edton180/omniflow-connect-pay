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

/** Segurança do Trabalho, fase 6b: CIPA com eleição online secreta, reuniões, brigada e ordem de serviço da NR-1. */
class SstCipaTest extends TestCase
{
    use RefreshDatabase;

    public function test_eleicao_da_cipa_voto_secreto_apuracao_e_ordem_de_servico(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Tec', 'email' => 'tec@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => 'Tec']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'admin']);
        $u = User::findOrFail($id);
        $call = function (string $op, string $table, array $values = [], ?string $rid = null) use ($u) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($u)->postJson('/api/data', $body);
        };
        DB::table('channels')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'name' => 'Zap', 'type' => 'whatsapp_bob', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');
        $other = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Padaria', 'document' => '11444777000161'])->assertOk()->json('data.0.id');
        $role = $call('insert', 'sst_roles', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Soldador'])->assertOk()->json('data.0.id');
        $cpfs = ['52998224725', '11144477735', '39053344705', '15350946056'];
        $e = [];
        foreach (['Ana', 'Bruno', 'Carla', 'Davi'] as $i => $n) {
            $e[] = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'role_id' => $role, 'name' => "$n Silva", 'cpf' => $cpfs[$i], 'phone' => '1198888777'.$i, 'admission_date' => '2020-0'.($i + 1).'-01', 'status' => 'active'])->assertOk()->json('data.0.id');
        }
        $outsider = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $other, 'name' => 'Rui', 'cpf' => '86288366757', 'status' => 'active'])->assertOk()->json('data.0.id');

        $term = $call('insert', 'sst_cipa_terms', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'CIPA 2027/2028', 'starts_on' => '2027-03-01', 'ends_on' => '2028-02-28', 'seats' => 1, 'alternates' => 1])->assertOk()->json('data.0.id');
        $call('update', 'sst_cipa_terms', ['status' => 'election', 'election_ends_at' => now()->addDays(3)->toDateTimeString()], $term)->assertStatus(422); // sem candidatos
        $call('insert', 'sst_cipa_candidates', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $other, 'employee_id' => $outsider])->assertStatus(422);
        $c1 = $call('insert', 'sst_cipa_candidates', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[0]])->assertOk()->json('data.0.id');
        $c2 = $call('insert', 'sst_cipa_candidates', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[1]])->assertOk()->json('data.0.id');
        $c3 = $call('insert', 'sst_cipa_candidates', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[2]])->assertOk()->json('data.0.id');
        $this->assertSame(3, (int) DB::table('sst_cipa_candidates')->where('id', $c3)->value('number'));

        // Abre a votação: um link por funcionário e convite no WhatsApp
        $call('update', 'sst_cipa_terms', ['status' => 'election', 'election_ends_at' => now()->addDays(3)->toDateTimeString()], $term)->assertOk();
        $this->assertSame(4, DB::table('sst_cipa_voters')->where('term_id', $term)->count());
        // O link vai só no convite; o banco guarda o hash
        $tokens = DB::table('sst_cipa_voters as v')->join('scheduled_messages as m', 'm.id', '=', 'v.message_id')->where('v.term_id', $term)
            ->pluck('m.body', 'v.employee_id')->map(fn ($b) => substr($b, -40));
        $this->assertCount(4, $tokens);
        $this->assertSame(hash('sha256', $tokens[$e[0]]), DB::table('sst_cipa_voters')->where('employee_id', $e[0])->value('token'));
        $voter3 = DB::table('sst_cipa_voters')->where('employee_id', $e[3])->value('id');
        $call('delete', 'sst_cipa_voters', [], $voter3);
        $this->assertTrue(DB::table('sst_cipa_voters')->where('id', $voter3)->exists()); // eleitor não se apaga pela API
        // Novo link: só gestor; o anterior deixa de valer
        $old3 = $tokens[$e[3]];
        $url = $this->actingAs($u)->postJson('/api/functions/sst-cipa', ['action' => 'link', 'voter_id' => $voter3])->assertOk()->json('url');
        $tokens[$e[3]] = substr($url, -40);
        $this->getJson('/api/cipa/votar/'.$old3)->assertNotFound();
        $agentId = Schema::newId();
        DB::table('users')->insert(['id' => $agentId, 'name' => 'Agente', 'email' => 'agente@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $agentId, 'tenant_id' => $t, 'full_name' => 'Agente']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $agentId, 'tenant_id' => $t, 'role' => 'agent']);
        $this->actingAs(User::findOrFail($agentId))->postJson('/api/functions/sst-cipa', ['action' => 'link', 'voter_id' => $voter3])->assertNotFound();
        $call('insert', 'sst_cipa_candidates', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[3]])->assertStatus(422); // fechou
        $call('insert', 'sst_cipa_ballots', ['tenant_id' => $t, 'term_id' => $term, 'candidate_id' => $c1])->assertStatus(403);
        $call('update', 'sst_cipa_terms', ['seats' => 3], $term)->assertStatus(422);

        // Votação pelo link público
        $this->getJson('/api/cipa/votar/'.$tokens[$e[0]])->assertOk()->assertJsonPath('open', true)->assertJsonCount(3, 'candidates');
        $this->postJson('/api/cipa/votar/'.$tokens[$e[0]], ['candidate_id' => $c2])->assertOk();
        $this->postJson('/api/cipa/votar/'.$tokens[$e[0]], ['candidate_id' => $c1])->assertStatus(409);
        $this->postJson('/api/cipa/votar/'.$tokens[$e[1]], ['candidate_id' => $c2])->assertOk();
        $this->postJson('/api/cipa/votar/'.$tokens[$e[2]], ['candidate_id' => $c1])->assertOk();
        $this->postJson('/api/cipa/votar/'.$tokens[$e[3]], ['candidate_id' => Schema::newId()])->assertStatus(422);
        $this->postJson('/api/cipa/votar/'.$tokens[$e[3]], ['candidate_id' => null])->assertOk(); // branco
        $this->getJson('/api/cipa/votar/'.str_repeat('x', 40))->assertNotFound();
        // Cédula sem eleitor e sem hora
        $this->assertSame(['id', 'tenant_id', 'term_id', 'candidate_id'], array_keys((array) DB::table('sst_cipa_ballots')->first()));
        $call('delete', 'sst_cipa_ballots', [], (string) DB::table('sst_cipa_ballots')->value('id'));
        $this->assertSame(4, DB::table('sst_cipa_ballots')->where('term_id', $term)->count()); // cédula não se apaga pela API
        $call('update', 'sst_cipa_terms', ['status' => 'planning'], $term)->assertStatus(422);

        // Apuração: mais votado titular, o seguinte suplente
        $call('update', 'sst_cipa_terms', ['status' => 'active'], $term)->assertOk();
        $this->assertSame(['elected', 2], [DB::table('sst_cipa_candidates')->where('id', $c2)->value('result'), (int) DB::table('sst_cipa_candidates')->where('id', $c2)->value('votes')]);
        $this->assertSame('alternate', DB::table('sst_cipa_candidates')->where('id', $c1)->value('result'));
        $this->assertNull(DB::table('sst_cipa_candidates')->where('id', $c3)->value('result'));
        $this->assertSame('titular', DB::table('sst_cipa_members')->where('term_id', $term)->where('employee_id', $e[1])->value('role'));
        $this->postJson('/api/cipa/votar/'.$tokens[$e[3]], ['candidate_id' => null])->assertStatus(409);
        $call('delete', 'sst_cipa_terms', [], $term)->assertStatus(409);

        // Membros: presidente indicado pela empresa, vice entre os eleitos, cargo único
        $call('insert', 'sst_cipa_members', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[3], 'side' => 'employees', 'role' => 'presidente'])->assertStatus(422);
        $call('insert', 'sst_cipa_members', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[3], 'side' => 'employer', 'role' => 'presidente'])->assertOk();
        $call('insert', 'sst_cipa_members', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'employee_id' => $e[2], 'side' => 'employer', 'role' => 'presidente'])->assertStatus(422);

        // Reunião vai para a Agenda
        $meet = $call('insert', 'sst_cipa_meetings', ['tenant_id' => $t, 'term_id' => $term, 'company_id' => $company, 'scheduled_at' => now()->addDays(10)->toDateTimeString(), 'agenda' => 'Mapa de riscos'])->assertOk()->json('data.0.id');
        $ap = DB::table('sst_cipa_meetings')->where('id', $meet)->value('appointment_id');
        $this->assertStringStartsWith('Reunião ordinária da CIPA', DB::table('appointments')->where('id', $ap)->value('title'));
        $call('update', 'sst_cipa_meetings', ['status' => 'done', 'minutes' => 'Aprovado o mapa de riscos.'], $meet)->assertOk();
        $this->assertSame('completed', DB::table('appointments')->where('id', $ap)->value('status'));

        // Brigada
        $call('insert', 'sst_brigade_members', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $e[0], 'role' => 'lider'])->assertOk();
        $call('insert', 'sst_brigade_members', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $e[0], 'role' => 'brigadista'])->assertStatus(409);

        // Ordem de serviço: rascunho, emissão, ciência assinada e trava
        $os = $call('insert', 'sst_work_orders', ['tenant_id' => $t, 'company_id' => $company, 'role_id' => $role, 'title' => 'OS Soldador'])->assertOk()->json('data.0.id');
        $call('insert', 'sst_work_order_signs', ['tenant_id' => $t, 'order_id' => $os, 'company_id' => $company, 'employee_id' => $e[0]])->assertStatus(422);
        $call('update', 'sst_work_orders', ['status' => 'issued'], $os)->assertStatus(422);
        $call('update', 'sst_work_orders', ['content' => 'Riscos: fumos metálicos. Use máscara PFF2.', 'status' => 'issued'], $os)->assertOk();
        $this->assertNotNull(DB::table('sst_work_orders')->where('id', $os)->value('issued_at'));
        $call('update', 'sst_work_orders', ['content' => 'outro'], $os)->assertStatus(422);
        $sg = $call('insert', 'sst_work_order_signs', ['tenant_id' => $t, 'order_id' => $os, 'company_id' => $company, 'employee_id' => $e[0]])->assertOk()->json('data.0.id');
        $call('update', 'sst_work_order_signs', ['signature_url' => '/files/sst-docs/'.$t.'/a.png'], $sg)->assertOk();
        $this->assertNotNull(DB::table('sst_work_order_signs')->where('id', $sg)->value('signed_at'));
        $call('delete', 'sst_work_order_signs', [], $sg)->assertStatus(409);
        $call('delete', 'sst_work_orders', [], $os)->assertStatus(409);
        $call('delete', 'sst_employees', [], $e[0])->assertStatus(409);
    }
}
