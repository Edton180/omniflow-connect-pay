<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Segurança do Trabalho, fase 9: portais da empresa e do funcionário, pedidos, conversa, GED e ligação entre contas. */
class SstPortalTest extends TestCase
{
    use RefreshDatabase;

    private const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    public function test_portais_da_empresa_e_do_funcionario(): void
    {
        Storage::fake('public');
        $tenant = function (string $name) {
            $t = Schema::newId();
            DB::table('tenants')->insert(['id' => $t, 'name' => $name, 'slug' => strtolower($name), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

            return $t;
        };
        $t = $tenant('Clinica');
        $make = function (string $email, string $role, string $tenant) {
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $email]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

            return User::findOrFail($id);
        };
        $admin = $make('adm@teste.dev', 'admin', $t);
        $agent = $make('agente@teste.dev', 'agent', $t);
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $admin)->postJson('/api/functions/sst-portal', $body + ['tenant_id' => $t]);
        $row = function (string $table, array $v) use ($t) {
            $id = Schema::newId();
            DB::table($table)->insert(['id' => $id, 'tenant_id' => $t] + $v);

            return $id;
        };
        $company = $row('sst_companies', ['name' => 'Metalúrgica Teste', 'document' => '11222333000181', 'contact_name' => 'Ana', 'phone' => '11988887777']);
        $other = $row('sst_companies', ['name' => 'Outra', 'document' => '11444777000161']);
        $sector = $row('sst_sectors', ['company_id' => $company, 'name' => 'Usinagem']);
        $emp = $row('sst_employees', ['company_id' => $company, 'sector_id' => $sector, 'name' => 'João da Silva', 'cpf' => '39053344705', 'phone' => '11977776666', 'status' => 'active']);
        $emp2 = $row('sst_employees', ['company_id' => $company, 'name' => 'Maria Souza', 'cpf' => '52998224725', 'status' => 'active']);
        $doctor = $row('sst_professionals', ['name' => 'Dra. Lia', 'kind' => 'medico']);
        $exam = $row('sst_exams', ['name' => 'Audiometria', 'kind' => 'complementar', 'is_active' => true]);
        $aso = $row('sst_asos', ['company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'exam_date' => '2026-12-01', 'doctor_id' => $doctor, 'result' => 'apto', 'status' => 'draft']);
        $aso2 = $row('sst_asos', ['company_id' => $company, 'employee_id' => $emp2, 'kind' => 'admissional', 'exam_date' => '2026-12-02', 'doctor_id' => $doctor, 'result' => 'apto', 'status' => 'draft']);
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $emp, 'exam_id' => $exam, 'performed_at' => '2025-12-20', 'next_due' => now()->addDays(10)->toDateString()]);
        $ppe = $row('sst_ppe', ['name' => 'Protetor auricular', 'category' => 'auditiva', 'active' => true]);
        $del = $row('sst_ppe_deliveries', ['company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe, 'quantity' => 1, 'reason' => 'entrega', 'delivered_at' => '2026-12-01 12:00:00']);
        $del2 = $row('sst_ppe_deliveries', ['company_id' => $company, 'employee_id' => $emp2, 'ppe_id' => $ppe, 'quantity' => 1, 'reason' => 'entrega', 'delivered_at' => '2026-12-01 12:00:00']);
        $ltip = $row('sst_programs', ['company_id' => $company, 'kind' => 'ltip', 'title' => 'Laudo de insalubridade', 'version' => 1, 'status' => 'issued', 'issued_at' => now(), 'snapshot' => '{"risks":[]}']);
        $row('sst_programs', ['company_id' => $company, 'kind' => 'pgr', 'title' => 'PGR rascunho', 'version' => 1, 'status' => 'draft']);
        $row('sst_actions', ['company_id' => $company, 'title' => 'Enclausurar o compressor', 'status' => 'pending']);

        // ASO emitido ganha código de conferência pública
        $this->actingAs($admin)->postJson('/api/data', ['table' => 'sst_asos', 'op' => 'update', 'values' => ['status' => 'issued'], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $aso]]])->assertOk();
        DB::table('sst_asos')->where('id', $aso2)->update(['status' => 'issued']);
        $code = DB::table('sst_asos')->where('id', $aso)->value('auth_code');
        $this->assertMatchesRegularExpression('/^[2-9A-F]{10}$/', $code);
        $this->getJson('/api/validar/'.$code)->assertOk()->assertJson(['type' => 'aso', 'person' => 'João da Silva', 'cpf' => '***.533.447-**', 'result' => 'Apto']);

        // Acessos: só administradores e gerentes criam; o segredo não fica no banco
        $fn(['action' => 'access_create', 'company_id' => $company], $agent)->assertStatus(404);
        $ca = $fn(['action' => 'access_create', 'company_id' => $company])->assertOk()->json();
        $this->assertNull($ca['code']);
        $key = substr($ca['url'], strrpos($ca['url'], '/') + 1);
        $this->assertSame(40, strlen($key));
        $ea = $fn(['action' => 'access_create', 'company_id' => $company, 'employee_id' => $emp, 'send' => true])->assertOk()->json();
        $this->assertMatchesRegularExpression('/^[A-Z2-9]{5}-[A-Z2-9]{5}$/', $ea['code']);
        $this->assertFalse($ea['sent']);
        $this->assertStringContainsString('canal de WhatsApp', $ea['note']);
        $this->assertSame(0, DB::table('sst_portal_access')->where('secret_hash', $key)->orWhere('secret_hash', str_replace('-', '', $ea['code']))->count());
        $this->assertCount(2, $fn(['action' => 'accesses', 'company_id' => $company])->json('accesses'));
        $fn(['action' => 'access_create', 'company_id' => $other, 'employee_id' => $emp])->assertStatus(404); // funcionário de outra empresa

        $co = ['X-Portal-Key' => $key];
        $ee = ['X-Portal-Key' => strtolower($ea['code'])]; // código vale com traço e minúsculas
        $this->getJson('/api/portal', ['X-Portal-Key' => 'ABCDE12345'])->assertStatus(401);
        $this->getJson('/api/portal')->assertStatus(401);

        // Portal da empresa
        $v = $this->getJson('/api/portal', $co)->assertOk()->json();
        $this->assertSame('company', $v['kind']);
        $this->assertSame('Clinica', $v['clinic']['name']);
        $this->assertCount(2, $v['employees']);
        $this->assertSame('Audiometria', $v['exams_due'][0]['exam']);
        $this->assertSame([$ltip], array_column($v['programs'], 'id'));
        $this->assertSame('Enclausurar o compressor', $v['actions'][0]['title']);
        $this->assertCount(2, $v['asos']);
        $this->getJson('/api/portal/aso/'.$aso2, $co)->assertOk()->assertJsonPath('snapshot', null);
        $this->getJson('/api/portal/programa/'.$ltip, $co)->assertOk()->assertJsonPath('program.kind', 'ltip');

        // Portal do funcionário: só o que é dele
        $v = $this->getJson('/api/portal', $ee)->assertOk()->json();
        $this->assertSame('employee', $v['kind']);
        $this->assertSame([$aso], array_column($v['asos'], 'id'));
        $this->assertSame([$del], array_column($v['ppe'], 'id'));
        $this->assertSame([$ltip], array_column($v['programs'], 'id')); // laudo disponível ao trabalhador
        $this->assertArrayNotHasKey('employees', $v);
        $this->getJson('/api/portal/aso/'.$aso2, $ee)->assertStatus(404);

        // Assinatura remota da entrega de EPI
        $this->postJson('/api/portal/epi/'.$del2.'/assinar', ['signature' => self::PNG], $ee)->assertStatus(404);
        $this->postJson('/api/portal/epi/'.$del.'/assinar', ['signature' => 'data:image/png;base64,AAAA'], $ee)->assertStatus(422);
        $this->postJson('/api/portal/epi/'.$del.'/assinar', ['signature' => self::PNG], $co)->assertStatus(403);
        $this->postJson('/api/portal/epi/'.$del.'/assinar', ['signature' => self::PNG, 'geo' => '-23.55052,-46.63331'], $ee)->assertOk();
        $d = DB::table('sst_ppe_deliveries')->where('id', $del)->first();
        $this->assertNotNull($d->signed_at);
        $this->assertSame('portal', $d->signed_via);
        $this->assertStringStartsWith('/files/sst-docs/'.$t.'/epi/', $d->signature_url);
        Storage::disk('public')->assertExists(substr($d->signature_url, 7));
        $this->postJson('/api/portal/epi/'.$del.'/assinar', ['signature' => self::PNG], $ee)->assertStatus(409);
        // Assinatura pelo painel continua marcada como do painel
        $this->actingAs($admin)->postJson('/api/data', ['table' => 'sst_ppe_deliveries', 'op' => 'update', 'values' => ['signature_url' => '/files/sst-docs/'.$t.'/x.png', 'signed_via' => 'portal'], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $del2]]])->assertOk();
        $this->assertSame('painel', DB::table('sst_ppe_deliveries')->where('id', $del2)->value('signed_via'));

        // Pedidos da empresa: setor, funcionário e exame de quem ainda não está cadastrado
        $this->postJson('/api/portal/pedidos', ['kind' => 'atestado', 'data' => []], $co)->assertStatus(422);
        $this->postJson('/api/portal/pedidos', ['kind' => 'employee', 'data' => ['name' => 'Pedro', 'cpf' => '11111111111']], $co)->assertStatus(422);
        $rs = $this->postJson('/api/portal/pedidos', ['kind' => 'sector', 'data' => ['name' => 'Pintura']], $co)->assertOk()->json('id');
        $re = $this->postJson('/api/portal/pedidos', ['kind' => 'employee', 'data' => ['name' => 'Pedro Lima', 'cpf' => '111.444.777-35', 'sector_id' => $sector, 'role_id' => Schema::newId()]], $co)->assertOk()->json('id');
        $rx = $this->postJson('/api/portal/pedidos', ['kind' => 'exam', 'data' => ['name' => 'Carla Dias', 'cpf' => '86288366757', 'kind' => 'admissional', 'preferred_date' => '2027-01-10']], $co)->assertOk()->json('id');
        $p = json_decode(DB::table('sst_portal_requests')->where('id', $re)->value('payload'), true);
        $this->assertSame('11144477735', $p['cpf']);
        $this->assertNull($p['role_id']); // cargo que não é da empresa é ignorado

        // Atestado do funcionário (foto ou PDF)
        $this->post('/api/portal/pedidos', ['kind' => 'atestado', 'data' => json_encode(['starts_on' => '2026-12-20', 'days' => 3, 'cid' => 'j11'])], $ee + ['Accept' => 'application/json'])->assertStatus(422);
        $ra = $this->post('/api/portal/pedidos', ['kind' => 'atestado', 'data' => json_encode(['starts_on' => '2026-12-20', 'days' => 3, 'cid' => 'j11']),
            'file' => UploadedFile::fake()->create('atestado.pdf', 100, 'application/pdf')], $ee + ['Accept' => 'application/json'])->assertOk()->json('id');
        $this->assertSame('J11', json_decode(DB::table('sst_portal_requests')->where('id', $ra)->value('payload'), true)['cid']);

        // Clínica aprova e recusa
        $this->assertSame(4, $fn(['action' => 'requests'])->json('pending'));
        $fn(['action' => 'decide', 'id' => $rs, 'approve' => true], $agent)->assertStatus(404);
        $fn(['action' => 'decide', 'id' => $rs, 'approve' => false])->assertStatus(422); // recusa pede motivo
        $this->assertNotNull($fn(['action' => 'decide', 'id' => $rs, 'approve' => true])->assertOk()->json('record_id'));
        $this->assertTrue(DB::table('sst_sectors')->where('company_id', $company)->where('name', 'Pintura')->exists());
        $fn(['action' => 'decide', 'id' => $rs, 'approve' => true])->assertStatus(409);
        $fn(['action' => 'decide', 'id' => $re, 'approve' => false, 'reason' => 'CPF já cadastrado em outra empresa'])->assertOk();
        $fn(['action' => 'decide', 'id' => $rx, 'approve' => true])->assertStatus(422); // falta a data
        $sid = $fn(['action' => 'decide', 'id' => $rx, 'approve' => true, 'data' => ['scheduled_at' => '2027-01-10 08:00']])->assertOk()->json('record_id');
        $s = DB::table('sst_exam_schedules')->where('id', $sid)->first();
        $this->assertSame('Carla Dias', DB::table('sst_employees')->where('id', $s->employee_id)->value('name'));
        $this->assertSame('admissional', $s->kind);
        $lid = $fn(['action' => 'decide', 'id' => $ra, 'approve' => true])->assertOk()->json('record_id');
        $l = DB::table('sst_leaves')->where('id', $lid)->first();
        $this->assertSame(['2026-12-20', '2026-12-22', 'J11'], [$l->starts_on, $l->ends_on, $l->cid]);
        $this->assertTrue(DB::table('sst_documents')->where('employee_id', $emp)->where('category', 'atestado')->where('share_employee', true)->exists());

        // Conversa: a resposta e a decisão aparecem no portal
        $this->postJson('/api/portal/mensagens', ['body' => '  '], $co)->assertStatus(422);
        $this->postJson('/api/portal/mensagens', ['body' => 'Quando sai o PGR novo?'], $co)->assertOk();
        $th = $fn(['action' => 'threads'])->json('threads');
        $this->assertSame(1, (int) collect($th)->firstWhere('employee_id', null)['unread']);
        $fn(['action' => 'reply', 'company_id' => $company, 'body' => 'Na próxima semana.'])->assertOk();
        $msgs = $this->getJson('/api/portal', $co)->json('messages');
        $this->assertSame('Na próxima semana.', end($msgs)['body']);
        $this->assertNotNull(DB::table('sst_portal_messages')->where('body', 'Quando sai o PGR novo?')->value('read_at'));
        $v = $this->getJson('/api/portal', $ee)->json();
        $this->assertStringContainsString('atestado aprovado', end($v['messages'])['body']);
        $this->assertSame('atestado', $v['documents'][0]['category']);
        $this->assertCount(2, collect($this->getJson('/api/portal', $co)->json('requests'))->where('status', 'approved')); // o atestado não aparece para a empresa

        // GED com versões
        $call = fn (string $op, array $values, ?string $rid = null) => $this->actingAs($admin)->postJson('/api/data', ['table' => 'sst_documents', 'op' => $op, 'select' => '*', 'values' => $values]
            + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []));
        Storage::disk('public')->put('sst-docs/'.$t.'/ged/contrato.pdf', '%PDF-1.4 v1');
        Storage::disk('public')->put('sst-docs/'.$t.'/ged/contrato2.pdf', '%PDF-1.4 v2');
        $call('insert', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'Contrato', 'category' => 'contrato', 'file_url' => 'javascript:x'])->assertStatus(422);
        $d1 = $call('insert', ['tenant_id' => $t, 'company_id' => $company, 'title' => 'Contrato', 'category' => 'contrato', 'file_url' => '/files/sst-docs/'.$t.'/ged/contrato.pdf', 'file_name' => 'contrato.pdf', 'version' => 9])->assertOk()->json('data.0');
        $this->assertSame(1, (int) $d1['version']);
        $d2 = $call('insert', ['tenant_id' => $t, 'company_id' => $other, 'group_id' => $d1['group_id'], 'title' => 'Contrato', 'category' => 'contrato', 'file_url' => '/files/sst-docs/'.$t.'/ged/contrato2.pdf'])->assertOk()->json('data.0');
        $this->assertSame([2, $company], [(int) $d2['version'], $d2['company_id']]);
        $call('update', ['file_url' => '/files/sst-docs/x.pdf'], $d1['id'])->assertOk();
        $this->assertSame('/files/sst-docs/'.$t.'/ged/contrato.pdf', DB::table('sst_documents')->where('id', $d1['id'])->value('file_url'));
        $docs = $this->getJson('/api/portal', $co)->json('documents');
        $this->assertSame([$d2['id']], array_column(array_filter($docs, fn ($x) => $x['category'] === 'contrato'), 'id')); // só a última versão
        $this->assertSame('%PDF-1.4 v2', $this->get('/api/portal/arquivo/documento/'.$d2['id'], $co)->assertOk()->streamedContent());
        $this->get('/api/portal/arquivo/documento/'.$d1['id'], $co)->assertStatus(404); // versão antiga
        $this->get('/api/portal/arquivo/documento/'.$d2['id'], $ee)->assertStatus(404); // não liberado ao funcionário

        // Ligação entre contas: a empresa cliente que usa o sistema vê o portal na conta dela
        $client = $tenant('Cliente');
        $cadm = $make('cli@teste.dev', 'admin', $client);
        $cagent = $make('cli2@teste.dev', 'agent', $client);
        $inv = $fn(['action' => 'invite', 'company_id' => $company])->assertOk()->json();
        $this->assertMatchesRegularExpression('/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/', $inv['code']);
        $cf = fn (array $body, User $as) => $this->actingAs($as)->postJson('/api/functions/sst-portal', $body);
        $cf(['action' => 'client_accept', 'code' => $inv['code']], $cagent)->assertStatus(403);
        $fn(['action' => 'client_accept', 'code' => $inv['code']])->assertStatus(422); // a própria clínica não aceita
        $link = $cf(['action' => 'client_accept', 'code' => strtolower($inv['code'])], $cadm)->assertOk()->json('id');
        $cf(['action' => 'client_accept', 'code' => $inv['code']], $cadm)->assertStatus(404); // convite usado
        $this->assertSame('Clinica', $cf(['action' => 'client_links'], $cadm)->json('links.0.clinic'));
        $this->assertSame('Cliente', $fn(['action' => 'links'])->json('links.0.client'));
        $cv = $cf(['action' => 'client_view', 'link_id' => $link], $cadm)->assertOk()->json();
        $this->assertCount(3, $cv['employees']);
        $cf(['action' => 'client_view', 'link_id' => $link], $admin)->assertStatus(404); // a clínica não usa o lado do cliente
        $this->assertSame('%PDF-1.4 v2', base64_decode($cf(['action' => 'client_file', 'link_id' => $link, 'kind' => 'documento', 'id' => $d2['id']], $cadm)->assertOk()->json('data')));
        $cf(['action' => 'client_message', 'link_id' => $link, 'body' => 'Mensagem pela conta ligada'], $cadm)->assertOk();
        $this->assertSame('cli@teste.dev', DB::table('sst_portal_messages')->where('body', 'Mensagem pela conta ligada')->value('author'));
        $cf(['action' => 'link_revoke', 'id' => $link], $cadm)->assertOk();
        $cf(['action' => 'client_view', 'link_id' => $link], $cadm)->assertStatus(404);

        // Acesso cancelado deixa de entrar; novo código do funcionário cancela o anterior
        $fn(['action' => 'access_revoke', 'id' => $ca['id']])->assertOk();
        $this->getJson('/api/portal', $co)->assertStatus(401);
        $fn(['action' => 'access_create', 'company_id' => $company, 'employee_id' => $emp])->assertOk();
        $this->getJson('/api/portal', $ee)->assertStatus(401);

        // Tabelas internas fora da API genérica
        $this->assertFalse($this->actingAs($admin)->postJson('/api/data', ['table' => 'sst_portal_access', 'op' => 'select', 'select' => '*'])->isOk());
    }
}
