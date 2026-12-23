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

/** Segurança do Trabalho, fase 6a: cursos, turmas com vagas, presença, certificado, Agenda, lembrete e cobrança. */
class SstTrainingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_turma_vagas_presenca_certificado_e_cobranca(): void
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
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $t, 'name' => 'Zap', 'type' => 'whatsapp_bob', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');
        $other = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Padaria', 'document' => '11444777000161'])->assertOk()->json('data.0.id');
        $e1 = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João Silva', 'cpf' => '52998224725', 'phone' => '11988887777', 'status' => 'active'])->assertOk()->json('data.0.id');
        $e2 = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Ana Souza', 'cpf' => '11144477735', 'status' => 'active'])->assertOk()->json('data.0.id');
        $e3 = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $other, 'name' => 'Rui Lima', 'cpf' => '39053344705', 'status' => 'active'])->assertOk()->json('data.0.id');

        $course = $call('insert', 'sst_courses', ['tenant_id' => $t, 'name' => 'Trabalho em altura', 'nr' => 'NR-35', 'hours' => 8, 'validity_months' => 24])->assertOk()->json('data.0.id');
        $call('insert', 'sst_courses', ['tenant_id' => $t, 'name' => ' '])->assertStatus(422);
        $call('insert', 'sst_course_requirements', ['tenant_id' => $t, 'course_id' => $course, 'company_id' => $company])->assertOk();
        $call('insert', 'sst_course_requirements', ['tenant_id' => $t, 'course_id' => $course, 'company_id' => $company])->assertStatus(422);

        // Turma da empresa, 2 vagas, R$ 150 por participante; fim pelo curso (8 h) e compromisso na Agenda
        $start = now()->addDays(5)->setTime(12, 0)->toDateTimeString();
        $call('insert', 'sst_trainings', ['tenant_id' => $t, 'kind' => 'training', 'starts_at' => $start])->assertStatus(422);
        $tr = $call('insert', 'sst_trainings', ['tenant_id' => $t, 'kind' => 'training', 'course_id' => $course, 'company_id' => $company, 'starts_at' => $start, 'seats' => 2, 'price' => 150, 'cost' => 100, 'place' => 'Sala 1'])->assertOk()->json('data.0.id');
        $row = DB::table('sst_trainings')->where('id', $tr)->first();
        $this->assertSame(now()->addDays(5)->setTime(20, 0)->toDateTimeString(), (string) $row->ends_at);
        $this->assertSame('Treinamento: Trabalho em altura (NR-35)', DB::table('appointments')->where('id', $row->appointment_id)->value('title'));

        // Inscrição: empresa da turma, sem repetir, até as vagas; lembrete só para quem tem WhatsApp
        $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e3, 'company_id' => $other])->assertStatus(422);
        $p1 = $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e1, 'company_id' => $company])->assertOk()->json('data.0.id');
        $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e1, 'company_id' => $company])->assertStatus(422);
        $p2 = $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e2, 'company_id' => $company])->assertOk()->json('data.0.id');
        $call('update', 'sst_trainings', ['company_id' => null], $tr)->assertOk();
        $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e3, 'company_id' => $other])->assertStatus(422); // sem vagas
        $call('update', 'sst_trainings', ['seats' => 1], $tr)->assertStatus(422);
        $call('update', 'sst_trainings', ['seats' => 3], $tr)->assertOk();
        $p3 = $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e3, 'company_id' => $other])->assertOk()->json('data.0.id');
        $rem = DB::table('sst_training_participants')->where('id', $p1)->value('reminder_id');
        $this->assertNotNull($rem);
        $this->assertStringContainsString('Trabalho em altura', DB::table('scheduled_messages')->where('id', $rem)->value('body'));
        $this->assertNull(DB::table('sst_training_participants')->where('id', $p2)->value('reminder_id'));

        // Presença: assinatura marca presente e aprovado; certificado só com a turma concluída
        $call('update', 'sst_training_participants', ['signature_url' => 'javascript:x'], $p1)->assertStatus(422);
        $call('update', 'sst_training_participants', ['signature_url' => '/files/sst-docs/'.$t.'/p1.png'], $p1)->assertOk();
        $p = DB::table('sst_training_participants')->where('id', $p1)->first();
        $this->assertSame('present', $p->status);
        $this->assertTrue((bool) $p->passed);
        $this->assertNull($p->cert_code);
        $this->assertNull(DB::table('scheduled_messages')->where('id', $rem)->first()); // presente: sem lembrete
        $call('update', 'sst_training_participants', ['status' => 'absent'], $p2)->assertOk();
        $call('update', 'sst_training_participants', ['status' => 'present', 'score' => 40, 'passed' => false], $p3)->assertOk();

        $call('update', 'sst_trainings', ['status' => 'done'], $tr)->assertOk();
        $p = DB::table('sst_training_participants')->where('id', $p1)->first();
        $this->assertMatchesRegularExpression('/^[A-Z2-9]{10}$/', (string) $p->cert_code);
        $this->assertSame(now()->addDays(5)->addMonthsNoOverflow(24)->toDateString(), substr((string) $p->valid_until, 0, 10));
        $this->assertNull(DB::table('sst_training_participants')->where('id', $p2)->value('cert_code'));
        $this->assertNull(DB::table('sst_training_participants')->where('id', $p3)->value('cert_code'));
        $this->assertSame('completed', DB::table('appointments')->where('id', $row->appointment_id)->value('status'));
        $call('delete', 'sst_training_participants', [], $p1)->assertStatus(409);
        $call('delete', 'sst_trainings', [], $tr)->assertStatus(409);
        $call('delete', 'sst_courses', [], $course)->assertStatus(409);
        $call('delete', 'sst_employees', [], $e1)->assertStatus(409);

        // Conferência pública pelo código
        $check = $this->getJson('/api/validar/'.$p->cert_code)->assertOk();
        $this->assertSame('certificate', $check->json('type'));
        $this->assertSame('***.982.247-**', $check->json('cpf'));
        $this->assertSame('Trabalho em altura', $check->json('title'));
        $this->getJson('/api/validar/ABCDEFGHJK')->assertNotFound();
        DB::table('sst_programs')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'company_id' => $company, 'kind' => 'ltcat', 'title' => 'LTCAT', 'status' => 'issued', 'auth_code' => 'LTCAT23456', 'issued_at' => now(), 'valid_until' => '2020-01-01', 'created_at' => now(), 'updated_at' => now()]);
        $doc = $this->getJson('/api/validar/ltcat23456')->assertOk();
        $this->assertSame(['program', 'LTCAT', true], [$doc->json('type'), $doc->json('kind'), $doc->json('expired')]);

        // Reprovado depois: o certificado é cancelado
        $call('update', 'sst_training_participants', ['passed' => false], $p1)->assertOk();
        $this->assertNull(DB::table('sst_training_participants')->where('id', $p1)->value('cert_code'));
        $call('update', 'sst_training_participants', ['passed' => true], $p1)->assertOk();
        $this->assertNotNull(DB::table('sst_training_participants')->where('id', $p1)->value('cert_code'));

        // Cobrança: uma conta por empresa, sem os faltosos; não volta atrás
        $call('update', 'sst_trainings', ['billed' => true], $tr)->assertOk();
        $ar = DB::table('accounts_receivable')->where('tenant_id', $t)->orderBy('amount')->get();
        $this->assertCount(2, $ar);
        $this->assertEquals([150.0, 150.0], $ar->pluck('amount')->map(fn ($v) => (float) $v)->all());
        $this->assertNotNull(DB::table('sst_trainings')->where('id', $tr)->value('billed_at'));
        $call('update', 'sst_trainings', ['billed' => false], $tr)->assertStatus(422);
        // Depois de cobrada, a lista de inscritos não muda; com certificado emitido, o curso não muda
        $e4 = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Lia Prado', 'cpf' => '86288366757', 'status' => 'active'])->assertOk()->json('data.0.id');
        $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $tr, 'employee_id' => $e4, 'company_id' => $company])->assertStatus(422);
        $call('delete', 'sst_training_participants', [], $p1)->assertStatus(409);
        $nr10 = $call('insert', 'sst_courses', ['tenant_id' => $t, 'name' => 'NR-10 básico', 'nr' => 'NR-10', 'hours' => 40])->assertOk()->json('data.0.id');
        $call('update', 'sst_trainings', ['course_id' => $nr10], $tr)->assertStatus(422);

        // Evento sem curso; excluir apaga inscrições, lembretes e Agenda
        $ev = $call('insert', 'sst_trainings', ['tenant_id' => $t, 'kind' => 'event', 'title' => 'SIPAT 2027', 'starts_at' => $start])->assertOk()->json('data.0.id');
        $pe = $call('insert', 'sst_training_participants', ['tenant_id' => $t, 'training_id' => $ev, 'employee_id' => $e1, 'company_id' => $company])->assertOk()->json('data.0.id');
        $remEv = DB::table('sst_training_participants')->where('id', $pe)->value('reminder_id');
        $this->assertStringContainsString('do evento SIPAT 2027', DB::table('scheduled_messages')->where('id', $remEv)->value('body'));
        $apEv = DB::table('sst_trainings')->where('id', $ev)->value('appointment_id');
        $call('delete', 'sst_trainings', [], $ev)->assertOk();
        $this->assertFalse(DB::table('sst_training_participants')->where('id', $pe)->exists());
        $this->assertFalse(DB::table('scheduled_messages')->where('id', $remEv)->exists());
        $this->assertFalse(DB::table('appointments')->where('id', $apEv)->exists());
    }
}
