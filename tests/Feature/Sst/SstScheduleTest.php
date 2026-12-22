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

/** Segurança do Trabalho, fase 3b: agendamento de exame vira compromisso na Agenda e lembrete no WhatsApp. */
class SstScheduleTest extends TestCase
{
    use RefreshDatabase;

    public function test_agendamento_cria_agenda_e_lembrete(): void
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
        $emp = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João Silva', 'cpf' => '52998224725', 'phone' => '11987654321', 'status' => 'active'])->assertOk()->json('data.0.id');
        $at = now()->addDays(3)->setTime(13, 0)->utc();
        $values = ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'scheduled_at' => $at->toIso8601String(), 'place' => 'Clínica Centro'];

        // Sem canal de WhatsApp: entra na Agenda, sem lembrete e com o motivo
        $s = $call('insert', 'sst_exam_schedules', $values + ['appointment_id' => Schema::newId()])->assertOk()->json('data.0.id');
        $row = DB::table('sst_exam_schedules')->where('id', $s)->first();
        $appt = DB::table('appointments')->where('id', $row->appointment_id)->first();
        $this->assertSame('Exame periódico: João Silva', $appt->title);
        $this->assertSame('scheduled', $appt->status);
        $this->assertSame('5511987654321', DB::table('contacts')->where('id', $row->contact_id)->value('phone'));
        $this->assertSame($row->contact_id, DB::table('sst_employees')->where('id', $emp)->value('contact_id'));
        $this->assertNull($row->reminder_id);
        $this->assertSame('Nenhum canal de WhatsApp ativo.', $row->reminder_note);

        // Só o WhatsApp oficial: sem lembrete livre (fora da janela de 24 h exige modelo aprovado)
        $waba = Schema::newId();
        DB::table('channels')->insert(['id' => $waba, 'tenant_id' => $t, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $call('update', 'sst_exam_schedules', ['place' => 'Clínica Centro'], $s)->assertOk();
        $this->assertNull(DB::table('sst_exam_schedules')->where('id', $s)->value('reminder_id'));
        $this->assertStringContainsString('modelo aprovado', DB::table('sst_exam_schedules')->where('id', $s)->value('reminder_note'));

        // Com canal: lembrete na véspera; remarcar move o lembrete e o compromisso
        DB::table('channels')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'name' => 'WhatsApp', 'type' => 'whatsapp_bob', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $later = $at->copy()->addDay();
        $call('update', 'sst_exam_schedules', ['scheduled_at' => $later->toIso8601String()], $s)->assertOk();
        $row = DB::table('sst_exam_schedules')->where('id', $s)->first();
        $msg = DB::table('scheduled_messages')->where('id', $row->reminder_id)->first();
        $this->assertSame('pending', $msg->status);
        $this->assertSame($later->copy()->subDay()->format('Y-m-d H:i'), substr((string) $msg->send_at, 0, 16));
        $this->assertStringContainsString('Clínica Centro', $msg->body);
        $this->assertSame($later->format('Y-m-d H:i'), substr((string) DB::table('appointments')->where('id', $row->appointment_id)->value('start_time'), 0, 16));
        $this->assertSame(1, DB::table('appointments')->where('tenant_id', $t)->count());

        // Cancelar apaga o lembrete pendente e marca o compromisso como cancelado
        $call('update', 'sst_exam_schedules', ['status' => 'canceled'], $s)->assertOk();
        $this->assertSame(0, DB::table('scheduled_messages')->count());
        $this->assertSame('cancelled', DB::table('appointments')->where('id', $row->appointment_id)->value('status'));
        $call('update', 'sst_exam_schedules', ['status' => 'sumido'], $s)->assertStatus(422);

        // Excluir tira da Agenda; funcionário com agendamento não é excluído
        $call('delete', 'sst_employees', [], $emp)->assertStatus(409);
        $call('delete', 'sst_exam_schedules', [], $s)->assertOk();
        $this->assertSame(0, DB::table('appointments')->where('tenant_id', $t)->count());
    }
}
