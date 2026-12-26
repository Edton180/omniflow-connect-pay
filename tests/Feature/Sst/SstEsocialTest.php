<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use DOMDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use NFePHP\Common\Signer;
use Tests\TestCase;
use ZipArchive;

/** Segurança do Trabalho, fase 8: eventos de SST do eSocial (gerar, assinar, enviar, consultar, retificar, excluir). */
class SstEsocialTest extends TestCase
{
    use RefreshDatabase;

    public function test_eventos_de_sst_do_esocial(): void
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
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $admin)->postJson('/api/functions/sst-esocial', $body + ['tenant_id' => $t]);
        $row = function (string $table, array $v) use ($t) {
            $id = Schema::newId();
            DB::table($table)->insert(['id' => $id, 'tenant_id' => $t] + $v);

            return $id;
        };

        $doctor = $row('sst_professionals', ['name' => 'Dra. Lia Souza', 'kind' => 'medico', 'cpf' => '52998224725', 'council' => 'CRM', 'council_number' => '12345', 'council_state' => 'SP']);
        $eng = $row('sst_professionals', ['name' => 'Eng. Rui Lima', 'kind' => 'engenheiro', 'cpf' => '11144477735', 'council' => 'CREA', 'council_number' => '5061234567', 'council_state' => 'SP']);
        $company = $row('sst_companies', ['name' => 'Metalúrgica Teste', 'doc_type' => 'cnpj', 'document' => '11222333000181', 'zip' => '01001000', 'address' => 'Praça da Sé', 'number' => '100', 'district' => 'Sé', 'city' => 'São Paulo', 'state' => 'SP', 'pcmso_doctor_id' => $doctor, 'environment_responsible_id' => $eng]);
        $sector = $row('sst_sectors', ['company_id' => $company, 'name' => 'Usinagem']);
        $role = $row('sst_roles', ['company_id' => $company, 'name' => 'Torneiro', 'cbo' => '721215', 'description' => 'Opera torno mecânico convencional.']);
        $emp = $row('sst_employees', ['company_id' => $company, 'sector_id' => $sector, 'role_id' => $role, 'name' => 'João da Silva', 'cpf' => '39053344705', 'registration' => 'M-001', 'admission_date' => '2025-03-10', 'status' => 'active']);
        $clin = $row('sst_exams', ['name' => 'Exame clínico', 'esocial_code' => '0295', 'kind' => 'clinico', 'is_active' => true]);
        $audio = $row('sst_exams', ['name' => 'Audiometria', 'esocial_code' => '0281', 'kind' => 'complementar', 'is_active' => true]);
        $aso = $row('sst_asos', ['company_id' => $company, 'employee_id' => $emp, 'kind' => 'periodico', 'exam_date' => '2026-12-01', 'doctor_id' => $doctor, 'result' => 'apto', 'status' => 'issued']);
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $emp, 'exam_id' => $clin, 'aso_id' => $aso, 'performed_at' => '2026-12-01', 'result' => 'normal']);
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $emp, 'exam_id' => $audio, 'aso_id' => $aso, 'performed_at' => '2026-11-28', 'result' => 'normal']);
        $risk = $row('sst_risks', ['company_id' => $company, 'sector_id' => $sector, 'hazard_type' => 'fisico', 'hazard' => 'Ruído contínuo', 'esocial_code' => '02.01.001', 'assessment' => 'quantitativa', 'measured_value' => 88.4, 'limit_value' => 85, 'unit' => 'dB(A)', 'technique' => 'NHO-01', 'epi' => 'Protetor auricular', 'is_active' => true]);
        $ppe = $row('sst_ppe', ['name' => 'Protetor auricular', 'category' => 'auditiva', 'ca_number' => '5745', 'active' => true]);
        $row('sst_ppe_deliveries', ['company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe, 'quantity' => 1, 'reason' => 'entrega', 'delivered_at' => '2026-10-01 12:00:00', 'ca_number' => '5745']);
        $acc = $row('sst_accidents', ['company_id' => $company, 'employee_id' => $emp, 'occurred_at' => '2026-12-10 13:30:00', 'kind' => 'tipico', 'cat_type' => 'inicial', 'place' => 'Torno 3', 'description' => 'Corte no dedo ao trocar a ferramenta.', 'injury' => 'Corte', 'cid' => 'S61.0', 'removal' => true, 'status' => 'issued']);

        // Só administradores e gerentes
        $fn(['action' => 'status'], $agent)->assertStatus(404);
        $this->assertNull($fn(['action' => 'status'])->assertOk()->json('certificate'));
        $p = $fn(['action' => 'pending'])->assertOk()->json();
        $this->assertCount(1, $p['asos']);
        $this->assertCount(1, $p['cats']);
        $this->assertSame([$emp], array_column($p['exposures'], 'employee_id'));

        // S-2220 a partir do ASO: confere com o esquema oficial
        $ev = $fn(['action' => 'generate', 'event' => 'S-2220', 'source_id' => $aso])->assertOk()->json('event');
        $this->assertSame('ready', $ev['status'], json_encode($ev['errors']));
        $this->assertSame(36, strlen($ev['event_id']));
        $this->assertStringStartsWith('ID111222333000000', $ev['event_id']);
        $this->assertStringContainsString('<tpExameOcup>1</tpExameOcup>', $ev['xml']);
        $this->assertStringContainsString('<procRealizado>0281</procRealizado><ordExame>1</ordExame>', $ev['xml']); // primeira audiometria: referencial
        $this->assertStringContainsString('<nrInsc>11222333</nrInsc>', $ev['xml']);
        $fn(['action' => 'generate', 'event' => 'S-2220', 'source_id' => $aso])->assertOk(); // ainda não enviado: refaz no lugar
        $this->assertSame(1, DB::table('sst_esocial_events')->where('event', 'S-2220')->count());

        // S-2240 com o ruído medido, EPI com CA e responsável pelos registros
        $exp = $fn(['action' => 'generate', 'event' => 'S-2240', 'source_id' => $emp])->assertOk()->json('event');
        $this->assertSame('ready', $exp['status'], json_encode($exp['errors']));
        foreach (['<codAgNoc>02.01.001</codAgNoc>', '<tpAval>1</tpAval><intConc>88.4</intConc><limTol>85</limTol><unMed>4</unMed><tecMedicao>NHO-01</tecMedicao>', '<utilizEPI>2</utilizEPI><eficEpi>S</eficEpi><epi><docAval>5745</docAval></epi>', '<dtIniCondicao>2025-03-10</dtIniCondicao>', '<ideOC>4</ideOC>', '<nrInsc>11222333000181</nrInsc>'] as $frag) {
            $this->assertStringContainsString($frag, $exp['xml']);
        }

        // S-2210 sem os códigos das tabelas: erro em português; com eles, pronto
        $cat = $fn(['action' => 'generate', 'event' => 'S-2210', 'source_id' => $acc])->assertOk()->json('event');
        $this->assertSame('error', $cat['status']);
        $this->assertStringContainsString('parte do corpo atingida', implode(' ', $cat['errors']));
        $cat = $fn(['action' => 'rebuild', 'id' => $cat['id'], 'data' => ['situation_code' => '200004300', 'body_part_code' => '755030000', 'laterality' => '2', 'agent_code' => '302010300',
            'injury_code' => '702020000', 'hours_worked' => '04:30', 'ibge' => '3550308', 'care_time' => '14:10', 'treatment_days' => '7', 'doctor_name' => 'Dr. Paulo', 'doctor_oc' => '1', 'doctor_number' => '998877', 'doctor_uf' => 'SP']])->assertOk()->json('event');
        $this->assertSame('ready', $cat['status'], json_encode($cat['errors']));
        $this->assertStringContainsString('<hrAcid>1030</hrAcid>', $cat['xml']); // 13:30 UTC = 10:30 em Brasília
        $this->assertStringContainsString('<ideLocalAcid><tpInsc>1</tpInsc><nrInsc>11222333000181</nrInsc></ideLocalAcid>', $cat['xml']);

        // Envio exige certificado; senha errada recusada
        $fn(['action' => 'send', 'ids' => [$ev['id']]])->assertStatus(422);
        $pfx = base64_encode((string) file_get_contents(__DIR__.'/fixtures/esocial-teste.pfx'));
        $fn(['action' => 'certificate', 'file' => $pfx, 'password' => 'errada'])->assertStatus(422);
        $st = $fn(['action' => 'certificate', 'file' => $pfx, 'password' => '1234'])->assertOk()->json();
        $this->assertSame('11222333000181', $st['certificate']['document']);
        $this->assertSame(2, $st['environment']);
        $this->assertStringNotContainsString('1234', (string) DB::table('sst_esocial_config')->where('tenant_id', $t)->value('cert_password'));

        // Envio em lote (assinado e conferido) e consulta do recibo
        $sentBody = '';
        Http::fake(function (HttpRequest $r) use (&$sentBody) {
            if (str_contains($r->url(), 'enviarloteeventos')) {
                $sentBody = $r->body();

                return Http::response('<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><EnviarLoteEventosResponse><EnviarLoteEventosResult><eSocial xmlns="http://www.esocial.gov.br/schema/lote/eventos/envio/retornoEnvio/v1_1_0"><retornoEnvioLoteEventos><status><cdResposta>201</cdResposta><descResposta>Lote recebido com sucesso.</descResposta></status><dadosRecepcaoLote><protocoloEnvio>1.2.202612.0000000000000000001</protocoloEnvio></dadosRecepcaoLote></retornoEnvioLoteEventos></eSocial></EnviarLoteEventosResult></EnviarLoteEventosResponse></s:Body></s:Envelope>');
            }
            $ids = DB::table('sst_esocial_events')->where('status', 'sent')->orderByRaw("event = 'S-2210'")->pluck('event_id'); // a CAT é a recusada
            $evs = '';
            foreach ($ids as $i => $id) {
                $ok = $i < 2;
                $evs .= '<evento Id="'.$id.'"><retornoEvento><eSocial xmlns="http://www.esocial.gov.br/schema/evt/retornoEvento/v1_1_2"><retornoEvento><processamento><cdResposta>'.($ok ? '201' : '401').'</cdResposta><descResposta>'.($ok ? 'Sucesso.' : 'Lote com erro.').'</descResposta>'
                    .($ok ? '' : '<ocorrencias><ocorrencia><tipo>1</tipo><codigo>1234</codigo><descricao>Matrícula não encontrada no RET.</descricao><localizacao>ideVinculo</localizacao></ocorrencia></ocorrencias>')
                    .'</processamento>'.($ok ? '<recibo><nrRecibo>1.1.000000000000000000'.$i.'</nrRecibo></recibo>' : '').'</retornoEvento></eSocial></retornoEvento></evento>';
            }

            return Http::response('<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><ConsultarLoteEventosResponse><ConsultarLoteEventosResult><eSocial xmlns="http://www.esocial.gov.br/schema/lote/eventos/envio/retornoProcessamento/v1_3_0"><retornoProcessamentoLoteEventos><status><cdResposta>201</cdResposta><descResposta>Lote processado.</descResposta></status><retornoEventos>'.$evs.'</retornoEventos></retornoProcessamentoLoteEventos></eSocial></ConsultarLoteEventosResult></ConsultarLoteEventosResponse></s:Body></s:Envelope>');
        });
        $res = $fn(['action' => 'send', 'ids' => [$ev['id'], $exp['id'], $cat['id']]])->assertOk()->json();
        $this->assertSame(3, $res['sent']);
        $this->assertStringContainsString('<envioLoteEventos grupo="2">', $sentBody);
        $this->assertStringContainsString('<ideTransmissor><tpInsc>1</tpInsc><nrInsc>11222333000181</nrInsc></ideTransmissor>', $sentBody);
        $this->assertSame(3, substr_count($sentBody, '<SignatureValue>'));
        Http::assertSent(fn (HttpRequest $r) => str_contains($r->url(), 'producaorestrita') && str_contains($r->header('SOAPAction')[0] ?? '', 'EnviarLoteEventos'));
        $fn(['action' => 'generate', 'event' => 'S-2220', 'source_id' => $aso])->assertStatus(409); // aguardando retorno

        $chk = $fn(['action' => 'check'])->assertOk()->json();
        $this->assertSame(['accepted' => 2, 'rejected' => 1, 'waiting' => 0], $chk);
        $ok = DB::table('sst_esocial_events')->where('status', 'accepted')->orderBy('receipt')->get();
        $this->assertCount(2, $ok);
        $bad = DB::table('sst_esocial_events')->where('status', 'rejected')->first();
        $this->assertStringContainsString('Matrícula não encontrada', (string) $bad->errors);

        // Aceito: não gera de novo; retificação leva o recibo; exclusão vira S-3000
        $s2220 = DB::table('sst_esocial_events')->where('event', 'S-2220')->first();
        $fn(['action' => 'generate', 'event' => 'S-2220', 'source_id' => $aso])->assertStatus(409);
        $fn(['action' => 'delete', 'id' => $s2220->id])->assertStatus(409);
        $ret = $fn(['action' => 'retify', 'id' => $s2220->id])->assertOk()->json('event');
        $this->assertSame(2, (int) $ret['ind_retif']);
        $this->assertStringContainsString('<indRetif>2</indRetif><nrRecibo>'.$s2220->receipt.'</nrRecibo>', $ret['xml']);
        $fn(['action' => 'exclude', 'id' => $s2220->id])->assertStatus(409); // já há retificação em andamento
        $fn(['action' => 'delete', 'id' => $ret['id']])->assertOk();
        $exc = $fn(['action' => 'exclude', 'id' => $s2220->id])->assertOk()->json('event');
        $this->assertSame('ready', $exc['status'], json_encode($exc['errors']));
        $this->assertStringContainsString('<tpEvento>S-2220</tpEvento><nrRecEvt>'.$s2220->receipt.'</nrRecEvt><ideTrabalhador><cpfTrab>39053344705</cpfTrab>', $exc['xml']);

        // XML baixado vem assinado e a assinatura confere
        $xml = $fn(['action' => 'xml', 'id' => $s2220->id])->assertOk()->json('xml');
        $this->assertTrue(Signer::signatureCheck(preg_replace('/^<\?xml[^>]*\?>/', '', $xml)));
        $dom = new DOMDocument;
        $dom->loadXML($xml);
        $this->assertTrue($dom->schemaValidate(resource_path('esocial/v_S_01_03_00/evtMonit.xsd')));

        // Exposição sem mudança não volta para a fila; mudou o risco, volta
        $this->assertSame([], $fn(['action' => 'pending'])->json('exposures'));
        DB::table('sst_risks')->where('id', $risk)->update(['measured_value' => 91.2]);
        $this->assertTrue($fn(['action' => 'pending'])->json('exposures.0.changed'));

        // ZIP para o contador e link de leitura
        $zip = $fn(['action' => 'export', 'company_id' => $company])->assertOk()->json();
        $file = tempnam(sys_get_temp_dir(), 'z');
        file_put_contents($file, base64_decode($zip['base64']));
        $z = new ZipArchive;
        $z->open($file);
        $this->assertSame($zip['count'], $z->numFiles);
        $z->close();
        @unlink($file);
        $key = $fn(['action' => 'accountant_key', 'company_id' => $company])->assertOk()->json('key');
        $this->assertSame(hash('sha256', $key), DB::table('sst_companies')->where('id', $company)->value('esocial_key')); // só o hash fica no banco
        $panel = $this->getJson('/api/esocial-contador/'.$key)->assertOk()->json();
        $this->assertSame('Metalúrgica Teste', $panel['company']['name']);
        $this->assertCount(3, $panel['events']); // enviados (não os prontos)
        $this->get('/api/esocial-contador/'.$key.'/xml/'.$s2220->id)->assertOk()->assertHeader('Content-Type', 'application/xml; charset=UTF-8');
        $fn(['action' => 'accountant_key', 'company_id' => $company, 'revoke' => true])->assertOk();
        $this->getJson('/api/esocial-contador/'.$key)->assertStatus(404);

        // Assinatura ICP-Brasil de arquivo (.p7s destacado) que confere com o original
        $pdf = "%PDF-1.4\n% laudo de teste\n";
        $sig = $fn(['action' => 'sign_file', 'file' => base64_encode($pdf)])->assertOk()->json();
        $dir = sys_get_temp_dir().'/p7s-'.uniqid();
        mkdir($dir);
        file_put_contents($dir.'/doc.pdf', $pdf);
        file_put_contents($dir.'/sig.p7s', base64_decode($sig['base64']));
        $this->assertTrue(Process::path($dir)->run(['openssl', 'cms', '-verify', '-binary', '-noverify', '-inform', 'DER', '-in', 'sig.p7s', '-content', 'doc.pdf', '-out', 'out.txt'])->successful());
        array_map('unlink', glob($dir.'/*'));
        rmdir($dir);

        // S-2221 só com matrícula, laboratório e código do exame válidos
        $tox = $fn(['action' => 'generate', 'event' => 'S-2221', 'data' => ['employee_id' => $emp, 'exam_date' => '2026-12-05', 'lab_cnpj' => '11444777000161', 'exam_code' => 'AB123456789', 'doctor_name' => 'Dr. Paulo', 'doctor_crm' => '998877', 'doctor_uf' => 'SP']])->assertOk()->json('event');
        $this->assertSame('ready', $tox['status'], json_encode($tox['errors']));
        $this->assertSame('error', $fn(['action' => 'generate', 'event' => 'S-2221', 'data' => ['employee_id' => $emp, 'exam_date' => '2026-12-05', 'lab_cnpj' => '1', 'exam_code' => 'x']])->json('event.status'));

        // Empresa com eventos não pode ser apagada
        $this->actingAs($admin)->postJson('/api/data', ['table' => 'sst_companies', 'op' => 'delete', 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $company]]])->assertStatus(409);
    }
}
