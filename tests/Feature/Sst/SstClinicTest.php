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

/** Segurança do Trabalho: prontuário eletrônico, fichas clínicas, sala de atendimento e medidas dos exames. */
class SstClinicTest extends TestCase
{
    use RefreshDatabase;

    public function test_sala_de_atendimento_prontuario_e_medidas(): void
    {
        $make = function (string $slug) {
            $t = Schema::newId();
            DB::table('tenants')->insert(['id' => $t, 'name' => $slug, 'slug' => $slug, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $slug, 'email' => "$slug@teste.dev", 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => $slug]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'agent']);

            return [$t, User::findOrFail($id)];
        };
        [$t, $u] = $make('clinica');
        [$o, $stranger] = $make('outra');
        $call = function (string $op, string $table, array $values = [], ?string $rid = null, ?User $as = null) use ($u) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($as ?? $u)->postJson('/api/data', $body);
        };
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->json('data.0.id');
        $emp = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João Silva', 'cpf' => '52998224725', 'status' => 'active'])->json('data.0.id');
        $emp2 = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Ana Souza', 'cpf' => '39053344705', 'status' => 'active'])->json('data.0.id');

        // Ficha clínica: campos inválidos saem, chave gerada, lista com opções
        $form = $call('insert', 'sst_clinical_forms', ['tenant_id' => $t, 'name' => 'Anamnese', 'fields' => [
            ['label' => 'Hábitos', 'type' => 'section'], ['label' => 'Tabagismo', 'type' => 'select', 'options' => ['Não', 'Sim', '']],
            ['label' => 'Hipertensão', 'type' => 'yesno', 'key' => 'has'], ['label' => '', 'type' => 'text'], ['label' => 'X', 'type' => 'arquivo'],
        ]])->assertOk()->json('data.0');
        $fields = is_string($form['fields']) ? json_decode($form['fields'], true) : $form['fields'];
        $this->assertCount(3, $fields);
        $this->assertSame(['Não', 'Sim'], $fields[1]['options']);
        $this->assertSame('has', $fields[2]['key']);
        $call('insert', 'sst_clinical_forms', ['tenant_id' => $t, 'name' => ' '])->assertStatus(422);

        // Agendamento do dia vira atendimento com senha; segunda chegada do mesmo agendamento é recusada
        $sched = $call('insert', 'sst_exam_schedules', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'scheduled_at' => now()->toIso8601String(), 'remind' => false])->assertOk()->json('data.0.id');
        $c1 = $call('insert', 'sst_consultations', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'schedule_id' => $sched])->assertOk()->json('data.0');
        $this->assertSame(1, (int) $c1['queue_number']);
        $this->assertSame('waiting', $c1['status']);
        $this->assertNotNull($c1['arrived_at']);
        $call('insert', 'sst_consultations', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'schedule_id' => $sched])->assertStatus(422);
        $c2 = $call('insert', 'sst_consultations', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp2, 'kind' => 'admissional'])->json('data.0');
        $this->assertSame(2, (int) $c2['queue_number']);

        // Chamar, atender e concluir registram os horários; concluir marca o agendamento como realizado
        $call('update', 'sst_consultations', ['status' => 'called', 'room' => 'Consultório 1', 'queue_number' => 99], $c1['id'])->assertOk();
        $row = DB::table('sst_consultations')->where('id', $c1['id'])->first();
        $this->assertNotNull($row->called_at);
        $this->assertSame(1, (int) $row->queue_number);
        $call('update', 'sst_consultations', ['status' => 'in_progress', 'form_id' => $form['id'], 'answers' => ['has' => true, 'bad key' => 'x'], 'vitals' => ['pas' => 130, 'pad' => 85, 'weight' => 80, 'height' => 1.75, 'fc' => 999]], $c1['id'])->assertOk();
        $row = DB::table('sst_consultations')->where('id', $c1['id'])->first();
        $this->assertSame(['has' => true], json_decode($row->answers, true));
        $vitals = json_decode($row->vitals, true);
        $this->assertEquals(26.1, $vitals['bmi']);
        $this->assertArrayNotHasKey('fc', $vitals);
        $this->assertNotNull($row->started_at);
        $call('update', 'sst_consultations', ['status' => 'done'], $c1['id'])->assertOk();
        $this->assertNotNull(DB::table('sst_consultations')->where('id', $c1['id'])->value('finished_at'));
        $this->assertSame('done', DB::table('sst_exam_schedules')->where('id', $sched)->value('status'));
        $call('update', 'sst_consultations', ['status' => 'atendido'], $c2['id'])->assertStatus(422);

        // Audiometria: o resultado sai do audiograma (acima de 25 dB = alterado); acuidade e espirometria validadas
        DB::table('sst_exams')->insert(['id' => $audio = Schema::newId(), 'tenant_id' => $t, 'name' => 'Audiometria tonal', 'kind' => 'complementar', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $ee = $call('insert', 'sst_employee_exams', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'exam_id' => $audio, 'performed_at' => now()->toDateString(), 'result' => 'normal',
            'measurements' => ['type' => 'audiometria', 'right' => ['500' => 15, '4000' => 40, '9999' => 10], 'left' => ['500' => 10, '4000' => 300]]])->assertOk()->json('data.0.id');
        $row = DB::table('sst_employee_exams')->where('id', $ee)->first();
        $this->assertSame('alterado', $row->result);
        $this->assertEquals(['type' => 'audiometria', 'right' => ['500' => 15, '4000' => 40], 'left' => ['500' => 10]], json_decode($row->measurements, true));
        $call('update', 'sst_employee_exams', ['measurements' => ['type' => 'espirometria', 'cvf' => 4, 'vef1' => 2.8]], $ee)->assertOk();
        $this->assertEquals(70, json_decode(DB::table('sst_employee_exams')->where('id', $ee)->value('measurements'), true)['ratio']);

        // Vacinação: o intervalo entre doses e o reforço decidem a próxima data
        $hepb = $call('insert', 'sst_vaccines', ['tenant_id' => $t, 'name' => 'Hepatite B', 'doses' => 3, 'intervals' => [30]])->assertOk()->json('data.0');
        $this->assertSame([30, 30], is_string($hepb['intervals']) ? json_decode($hepb['intervals'], true) : $hepb['intervals']);
        $dt = $call('insert', 'sst_vaccines', ['tenant_id' => $t, 'name' => 'dT', 'doses' => 1, 'booster_months' => 120])->json('data.0.id');
        $call('insert', 'sst_vaccines', ['tenant_id' => $t, 'name' => 'X', 'doses' => 11])->assertStatus(422);
        $v1 = $call('insert', 'sst_employee_vaccines', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'vaccine_id' => $hepb['id'], 'dose' => 1, 'applied_on' => '2026-01-10'])->assertOk()->json('data.0');
        $this->assertSame('2026-02-09', substr($v1['next_due'], 0, 10));
        $this->assertNotNull($v1['created_by']);
        $v3 = $call('insert', 'sst_employee_vaccines', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'vaccine_id' => $hepb['id'], 'dose' => 3, 'applied_on' => '2026-03-10'])->json('data.0');
        $this->assertNull($v3['next_due']);
        $b = $call('insert', 'sst_employee_vaccines', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'vaccine_id' => $dt, 'applied_on' => '2026-01-10'])->json('data.0');
        $this->assertSame('2036-01-10', substr($b['next_due'], 0, 10));
        $call('insert', 'sst_employee_vaccines', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'vaccine_id' => $dt, 'applied_on' => now()->addDays(3)->toDateString()])->assertStatus(422);
        $call('delete', 'sst_vaccines', [], $dt)->assertStatus(409);

        // Outra clínica não vê nem grava
        $this->assertSame([], $call('select', 'sst_consultations', [], null, $stranger)->json('data'));
        $this->assertSame([], $call('select', 'sst_employee_vaccines', [], null, $stranger)->json('data'));
        $call('insert', 'sst_consultations', ['tenant_id' => $o, 'company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico'], null, $stranger)->assertStatus(422);
    }
}
