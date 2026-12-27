<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use App\Services\Sst\SstIndicators;
use App\Support\Settings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Segurança do Trabalho, fase 10a: indicadores, saúde da população e assistente de IA. */
class SstAiTest extends TestCase
{
    use RefreshDatabase;

    private const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    public function test_indicadores_populacao_e_assistente(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $make = function (string $email, string $tenant) {
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $email]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => 'agent']);

            return User::findOrFail($id);
        };
        $agent = $make('agente@teste.dev', $t);
        $o = Schema::newId();
        DB::table('tenants')->insert(['id' => $o, 'name' => 'Outra', 'slug' => 'outra', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $stranger = $make('outro@teste.dev', $o);
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $agent)->postJson('/api/functions/sst-ai', $body + ['tenant_id' => $t]);
        $row = function (string $table, array $v) use ($t) {
            $id = Schema::newId();
            DB::table($table)->insert(['id' => $id, 'tenant_id' => $t] + $v);

            return $id;
        };
        $company = $row('sst_companies', ['name' => 'Metalúrgica', 'document' => '11222333000181', 'cnae' => '2512800', 'risk_grade' => 3]);
        $sector = $row('sst_sectors', ['company_id' => $company, 'name' => 'Usinagem']);
        $role = $row('sst_roles', ['company_id' => $company, 'name' => 'Torneiro', 'cbo' => '721215']);
        $e1 = $row('sst_employees', ['company_id' => $company, 'sector_id' => $sector, 'role_id' => $role, 'name' => 'A', 'cpf' => '39053344705', 'birth_date' => now()->subYears(30)->toDateString(), 'gender' => 'M', 'status' => 'active']);
        $e2 = $row('sst_employees', ['company_id' => $company, 'sector_id' => $sector, 'role_id' => $role, 'name' => 'B', 'cpf' => '52998224725', 'birth_date' => now()->subYears(50)->toDateString(), 'gender' => 'F', 'status' => 'active']);
        $row('sst_employees', ['company_id' => $company, 'name' => 'C', 'cpf' => '11144477735', 'status' => 'dismissed']);
        $audio = $row('sst_exams', ['name' => 'Audiometria', 'kind' => 'complementar', 'is_active' => true]);
        $clin = $row('sst_exams', ['name' => 'Exame clínico', 'kind' => 'clinico', 'is_active' => true]);
        $row('sst_risks', ['company_id' => $company, 'sector_id' => $sector, 'hazard_type' => 'fisico', 'hazard' => 'Ruído contínuo', 'measured_value' => 92, 'limit_value' => 85, 'unit' => 'dB(A)', 'is_active' => true]);
        // e1 com audiometria vencida e alterada; e2 em dia
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $e1, 'exam_id' => $audio, 'performed_at' => now()->subMonths(11)->toDateString(), 'result' => 'alterado', 'next_due' => now()->subMonths(1)->toDateString()]);
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $e2, 'exam_id' => $audio, 'performed_at' => now()->subMonth()->toDateString(), 'result' => 'normal', 'next_due' => now()->addMonths(11)->toDateString()]);
        $row('sst_leaves', ['company_id' => $company, 'employee_id' => $e1, 'reason' => 'doenca', 'cid' => 'M545', 'starts_on' => now()->subDays(9)->toDateString(), 'ends_on' => now()->subDays(0)->toDateString(), 'days' => 10]);
        $row('sst_leaves', ['company_id' => $company, 'employee_id' => $e2, 'reason' => 'doenca', 'cid' => 'F32.1', 'starts_on' => now()->subDays(4)->toDateString(), 'ends_on' => now()->subDays(3)->toDateString(), 'days' => 2]);

        // Indicadores
        $this->assertSame(['V', 'Transtornos mentais e comportamentais'], SstIndicators::chapter('F32.1'));
        $this->assertSame('XIX', SstIndicators::chapter('T14')[0]);
        $this->assertNull(SstIndicators::chapter('abc'));
        $ind = $fn(['action' => 'indicators', 'company_id' => $company, 'months' => 12])->assertOk()->json();
        $this->assertSame(2, $ind['lives']);
        $this->assertSame(1, $ind['exams']['overdue']);
        $this->assertEquals(50, $ind['exams']['compliance']);
        $this->assertSame(12, $ind['absence']['days']);
        $this->assertCount(12, $ind['monthly']);
        $pop = $fn(['action' => 'population', 'company_id' => $company])->assertOk()->json();
        $this->assertSame('XIII', $pop['cid_chapters'][0]['chapter']);
        $this->assertSame(10, $pop['cid_chapters'][0]['days']);
        $this->assertSame(['exam' => 'Audiometria', 'total' => 2, 'altered' => 1], $pop['altered'][0]);
        $this->assertSame(1, collect($pop['ages'])->firstWhere('band', '25 a 34')['M']);
        $fn(['action' => 'indicators'], $stranger)->assertStatus(404);

        // Sem chave de IA: mensagem clara
        $this->assertStringContainsString('Provedores de IA', $fn(['action' => 'exams', 'company_id' => $company, 'role_id' => $role])->json('error'));
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'provider' => 'openai', 'api_key_encrypted' => Crypt::encryptString('sk-teste'), 'is_active' => true]);

        $sent = [];
        $answer = null;
        Http::fake(['api.openai.com/*' => function (HttpRequest $r) use (&$sent, &$answer) {
            $sent[] = $r->data();

            return Http::response(['choices' => [['message' => ['content' => "```json\n".json_encode($answer)."\n```"]]]]);
        }]);

        // Exames sugeridos: ids conferidos com o catálogo, nome livre quando não existe
        $answer = ['exams' => [
            ['exam_id' => $audio, 'name' => 'Audiometria', 'periodic_months' => 12, 'on_admission' => true, 'on_dismissal' => true, 'reason' => 'Ruído acima de 85 dB(A), NR-7 anexo II'],
            ['exam_id' => 'inventado', 'name' => 'Espirometria', 'periodic_months' => 24],
        ], 'notes' => 'ok'];
        $r = $fn(['action' => 'exams', 'company_id' => $company, 'role_id' => $role])->assertOk()->json('result');
        $this->assertSame($audio, $r['exams'][0]['exam_id']);
        $this->assertNull($r['exams'][1]['exam_id']);
        $prompt = $sent[0]['messages'][1]['content'];
        $this->assertStringContainsString('Ruído contínuo', $prompt);
        $this->assertStringNotContainsString('39053344705', $prompt);
        $this->assertSame(1, $fn(['action' => 'apply_exams', 'company_id' => $company, 'role_id' => $role, 'items' => $r['exams']])->json('added'));
        $this->assertSame(0, $fn(['action' => 'apply_exams', 'company_id' => $company, 'role_id' => $role, 'items' => $r['exams']])->json('added'));
        $this->assertTrue(DB::table('sst_exam_rules')->where('role_id', $role)->where('exam_id', $audio)->where('on_dismissal', true)->exists());

        // Foto do setor: imagem vai junto; riscos fora do formato são descartados; escala da matriz
        $answer = ['risks' => [
            ['hazard_type' => 'acidente', 'hazard' => 'Partes móveis sem proteção', 'probability' => 3, 'severity' => 4, 'controls' => 'Proteção fixa', 'epi' => 'Óculos'],
            ['hazard_type' => 'xyz', 'hazard' => 'Inválido'],
            ['hazard_type' => 'fisico', 'hazard' => 'Ruído', 'probability' => 99],
        ]];
        $r = $fn(['action' => 'photo', 'company_id' => $company, 'sector_id' => $sector, 'image' => self::PNG])->assertOk()->json('result');
        $this->assertCount(2, $r['risks']);
        $this->assertNull($r['risks'][1]['probability']);
        $this->assertSame('image_url', end($sent)['messages'][1]['content'][1]['type']);
        $fn(['action' => 'photo', 'company_id' => $company, 'image' => 'data:text/html;base64,PGI+'])->assertStatus(422);
        $this->assertSame(2, $fn(['action' => 'add_risks', 'company_id' => $company, 'sector_id' => $sector, 'items' => $r['risks']])->json('added'));
        $added = DB::table('sst_risks')->where('hazard', 'Partes móveis sem proteção')->first();
        $this->assertNotNull($added->score);

        // Atestado: CID normalizado, datas conferidas
        $answer = ['cid' => 'm54.5', 'days' => 3, 'starts_on' => '2026-12-20', 'issued_on' => 'ontem', 'doctor' => 'Dra. Lia', 'crm' => 'CRM-SP 12345'];
        $r = $fn(['action' => 'atestado', 'image' => self::PNG])->assertOk()->json('result');
        $this->assertSame(['M545', 3, '2026-12-20', null], [$r['cid'], $r['days'], $r['starts_on'], $r['issued_on']]);

        // Laudo de audiometria: limiares validados e resultado recalculado pela NR-7 (40 dB em 4 kHz = alterado)
        $answer = ['result' => 'normal', 'findings' => 'Entalhe em 4 kHz.', 'measurements' => ['right' => ['500' => 15, '4000' => 40, '9999' => 10], 'left' => ['500' => 'x']], 'performed_on' => '2026-12-20'];
        $r = $fn(['action' => 'exam', 'image' => self::PNG, 'exam_name' => 'Audiometria', 'type' => 'audiometria'])->assertOk()->json('result');
        $this->assertSame(['alterado', 'Entalhe em 4 kHz.', '2026-12-20'], [$r['result'], $r['notes'], $r['performed_on']]);
        $this->assertEquals(['500' => 15, '4000' => 40], $r['measurements']['right']);
        $answer = ['result' => 'talvez', 'measurements' => ['cvf' => 4]];
        $r = $fn(['action' => 'exam', 'image' => self::PNG, 'exam_name' => 'Hemograma'])->assertOk()->json('result');
        $this->assertSame([null, null], [$r['result'], $r['measurements']]);

        // Resumo e PCMSO; resposta fora do formato
        $answer = ['headline' => 'Exames em atraso', 'text' => 'Metade em dia.', 'actions' => ['Agendar audiometria', 3]];
        $r = $fn(['action' => 'summary', 'company_id' => $company])->assertOk()->json('result');
        $this->assertSame(['Agendar audiometria'], $r['actions']);
        $answer = ['sections' => [['title' => 'Objetivo', 'body' => 'Promover a saúde.']], 'notes' => ''];
        $this->assertSame('Objetivo', $fn(['action' => 'pcmso', 'company_id' => $company])->json('result.sections.0.title'));
        $answer = 'sem json';
        Http::fake(['api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => 'não sei']]]])]);
        $this->assertStringContainsString('fora do formato', $fn(['action' => 'pcmso', 'company_id' => $company])->json('error'));

        $runs = $fn(['action' => 'history'])->assertOk()->json('runs');
        $this->assertCount(7, $runs);
        $this->assertSame('openai', $runs[0]['provider']);
        $fn(['action' => 'history'], $stranger)->assertStatus(404);

        // De onde vem a IA (sem a chave) e as chaves para desligar: sistema, empresa, plano
        $st = $fn(['action' => 'status'])->assertOk()->json();
        $this->assertTrue($st['enabled']);
        $this->assertSame(['provider' => 'openai', 'name' => 'OpenAI', 'model' => \App\Services\AI\AiProviders::DEFAULT_MODELS['openai']], $st['text']);
        $this->assertStringNotContainsString('sk-teste', json_encode($st));
        Settings::save(['sst_ai_enabled' => false]);
        $this->assertSame('system', $fn(['action' => 'status'])->json('blocked_by'));
        $fn(['action' => 'summary', 'company_id' => $company])->assertStatus(403);
        Settings::save(['sst_ai_enabled' => true]);
        DB::table('tenant_feature_overrides')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'feature_key' => 'sst_ai', 'enabled' => false]);
        $this->assertSame('company', $fn(['action' => 'status'])->json('blocked_by'));
        $fn(['action' => 'atestado', 'image' => self::PNG])->assertStatus(403);
        DB::table('tenant_feature_overrides')->where('tenant_id', $t)->delete();
        $plan = Schema::newId();
        DB::table('plans')->insert(['id' => $plan, 'name' => 'Sem IA', 'price' => 0, 'features' => json_encode(['modules' => ['sst' => true, 'sst_ai' => false]])]);
        DB::table('tenants')->where('id', $t)->update(['plan_id' => $plan]);
        $this->assertSame('plan', $fn(['action' => 'status'])->json('blocked_by'));
        DB::table('plans')->where('id', $plan)->update(['features' => json_encode(['modules' => ['sst' => true]])]);
        $this->assertTrue($fn(['action' => 'status'])->json('enabled'));
    }
}
