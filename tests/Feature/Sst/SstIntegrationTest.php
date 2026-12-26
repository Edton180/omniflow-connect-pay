<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;
use ZipArchive;

/** Segurança do Trabalho, fase 10c: pasta de importação, API para ERP e folha e espaço de documentos por plano. */
class SstIntegrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_importacao_api_e_armazenamento(): void
    {
        Storage::fake('public');
        $plan = Schema::newId();
        DB::table('plans')->insert(['id' => $plan, 'name' => 'Clínica', 'price' => 10, 'features' => json_encode(['modules' => ['sst' => false], 'sst_storage_mb' => 1])]);
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica Vida', 'slug' => 'clinica', 'is_active' => true, 'plan_id' => $plan, 'created_at' => now(), 'updated_at' => now()]);
        $make = function (string $email, string $role) use ($t) {
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => $email]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => $role]);

            return User::findOrFail($id);
        };
        $admin = $make('adm@teste.dev', 'tenant_admin');
        $agent = $make('agente@teste.dev', 'agent');
        $company = Schema::newId();
        DB::table('sst_companies')->insert(['id' => $company, 'tenant_id' => $t, 'name' => 'Metalúrgica Teste', 'document' => '11222333000181']);
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $admin)->postJson('/api/functions/sst-integration', $body + ['tenant_id' => $t]);

        // Pasta de importação pela tela: CSV com erros por linha
        $fn(['action' => 'overview'], $agent)->assertStatus(403);
        $csv = "Nome;CPF;Admissão;Setor;Cargo;CBO;Situação\nAna Souza;390.533.447-05;02/01/2024;Usinagem;Torneiro;7214-10;\nBeto;123;01/01/2024;Usinagem;Torneiro;;\n"
            ."Caio Lima;529.982.247-25;31/02/2024;Solda;Soldador;;\nDora Reis;111.444.777-35;05/05/2023;Solda;Soldador;7243-15;Desligado\n";
        $r = $fn(['action' => 'import', 'company_id' => $company, 'file_name' => 'folha.csv', 'file' => base64_encode(mb_convert_encoding($csv, 'Windows-1252', 'UTF-8'))])->assertOk()->json();
        $this->assertSame(['partial', 2, 0], [$r['status'], $r['created'], $r['updated']]);
        $this->assertSame([[3, 'CPF inválido'], [4, 'Data inválida em admissão']], array_map(fn ($e) => [$e['line'], $e['error']], $r['errors']));
        $ana = DB::table('sst_employees')->where('cpf', '39053344705')->first();
        $this->assertSame('2024-01-02', $ana->admission_date);
        $this->assertSame('dismissed', DB::table('sst_employees')->where('cpf', '11144477735')->value('status'));
        $this->assertSame('721410', DB::table('sst_roles')->where('id', $ana->role_id)->value('cbo'));
        $this->assertSame(2, DB::table('sst_sectors')->where('company_id', $company)->count());
        $this->assertSame(1, DB::table('sst_employee_history')->where('employee_id', $ana->id)->count());
        $fn(['action' => 'import', 'company_id' => Schema::newId(), 'file_name' => 'x.csv', 'file' => base64_encode($csv)])->assertStatus(404);
        $fn(['action' => 'import', 'company_id' => $company, 'file_name' => 'x.csv', 'file' => base64_encode("Nome;Telefone\nA;1\n")])->assertStatus(422);

        // XLSX: atualiza a Ana (mesmo CPF) e cria outro; data em número de série do Excel
        $xlsx = tempnam(sys_get_temp_dir(), 'x');
        $zip = new ZipArchive;
        $zip->open($xlsx, ZipArchive::OVERWRITE);
        $zip->addFromString('xl/sharedStrings.xml', '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Nome</t></si><si><t>CPF</t></si><si><t>Admissão</t></si><si><t>Ana Souza Lima</t></si><si><t>39053344705</t></si><si><t>Eva Prado</t></si><si><t>52998224725</t></si></sst>');
        $zip->addFromString('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            .'<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'
            .'<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c></row>'
            .'<row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3" t="s"><v>6</v></c><c r="C3"><v>45658</v></c></row></sheetData></worksheet>');
        $zip->close();
        $r = $fn(['action' => 'import', 'company_id' => $company, 'file_name' => 'folha.xlsx', 'file' => base64_encode(file_get_contents($xlsx))])->assertOk()->json();
        @unlink($xlsx);
        $this->assertSame(['done', 1, 1], [$r['status'], $r['created'], $r['updated']]);
        $this->assertSame('Ana Souza Lima', DB::table('sst_employees')->where('id', $ana->id)->value('name'));
        $this->assertSame('2025-01-01', DB::table('sst_employees')->where('cpf', '52998224725')->value('admission_date'));

        // XML de admissão do eSocial
        $xml = '<eSocial xmlns="http://www.esocial.gov.br/schema/evt/evtAdmissao/v_S_01_03_00"><evtAdmissao><trabalhador><cpfTrab>85441735007</cpfTrab><nmTrab>Fábio Nunes</nmTrab><sexo>M</sexo></trabalhador>'
            .'<vinculo><matricula>778</matricula><infoCeletista><dtAdm>2025-03-10</dtAdm></infoCeletista><infoContrato><nmCargo>Soldador</nmCargo></infoContrato></vinculo></evtAdmissao></eSocial>';
        $this->assertSame(1, $fn(['action' => 'import', 'company_id' => $company, 'file_name' => 's2200.xml', 'file' => base64_encode($xml)])->json('created'));
        $this->assertSame('778', DB::table('sst_employees')->where('cpf', '85441735007')->value('registration'));
        $ov = $fn(['action' => 'overview'])->assertOk()->json();
        $this->assertCount(3, $ov['imports']);
        $this->assertEqualsCanonicalizing(['csv', 'xlsx', 'xml'], array_column($ov['imports'], 'format'));
        $this->assertNotNull($ov['imports'][0]['file_url']);

        // API para ERP e folha: token da empresa; recusa sem o módulo no plano
        $token = 'of_'.str_repeat('k', 40);
        DB::table('api_tokens')->insert(['id' => $tid = Schema::newId(), 'tenant_id' => $t, 'name' => 'Folha', 'token_hash' => hash('sha256', $token), 'last_four' => 'kkkk']);
        $api = fn () => $this->withHeader('Authorization', 'Bearer '.$token);
        $this->getJson('/api/v1/sst/funcionarios')->assertStatus(401);
        $api()->getJson('/api/v1/sst/funcionarios')->assertStatus(403);
        DB::table('tenant_feature_overrides')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'feature_key' => 'sst', 'enabled' => true]);
        $list = $api()->getJson('/api/v1/sst/funcionarios?empresa_id='.$company.'&por_pagina=2')->assertOk()->json();
        $this->assertSame(4, $list['meta']['total']);
        $this->assertCount(2, $list['data']);
        $this->assertSame('Ana Souza Lima', $api()->getJson('/api/v1/sst/funcionarios?cpf=390.533.447-05')->json('data.0.name'));
        $api()->getJson('/api/v1/sst/funcionarios?empresa_id='.Schema::newId())->assertNotFound();
        $res = $api()->postJson('/api/v1/sst/funcionarios', ['empresa_id' => $company, 'funcionarios' => [
            ['nome' => 'Gil Matos', 'cpf' => '76200564086', 'admissao' => '2025-06-01', 'setor' => 'Expedição'],
            ['name' => 'Eva Prado', 'cpf' => '52998224725', 'dismissal_date' => '2025-12-01'],
        ]])->assertOk()->json('data');
        $this->assertSame([1, 1], [$res['created'], $res['updated']]);
        $this->assertSame('dismissed', DB::table('sst_employees')->where('cpf', '52998224725')->value('status'));
        $this->assertSame($tid, DB::table('sst_imports')->where('source', 'api')->value('api_token_id'));
        $api()->post('/api/v1/sst/funcionarios', ['empresa_id' => $company, 'arquivo' => UploadedFile::fake()->createWithContent('folha.csv', "Nome;CPF\nHelena;39053344705\n")],
            ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.updated', 1);
        $api()->postJson('/api/v1/sst/funcionarios', ['empresa_id' => $company, 'funcionarios' => [['nome' => 'X', 'cpf' => '1']]])->assertStatus(422);
        $aso = Schema::newId();
        DB::table('sst_asos')->insert(['id' => $aso, 'tenant_id' => $t, 'company_id' => $company, 'employee_id' => $ana->id, 'kind' => 'periodico', 'exam_date' => now()->subDays(3)->toDateString(), 'result' => 'apto', 'status' => 'issued']);
        DB::table('sst_asos')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'company_id' => $company, 'employee_id' => $ana->id, 'kind' => 'periodico', 'exam_date' => now()->toDateString(), 'status' => 'draft']);
        $this->assertSame([$aso], array_column($api()->getJson('/api/v1/sst/asos')->assertOk()->json('data'), 'id'));
        DB::table('sst_leaves')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'company_id' => $company, 'employee_id' => $ana->id, 'reason' => 'doenca', 'cid' => 'J11', 'starts_on' => now()->subDays(2)->toDateString()]);
        $this->assertSame('J11', $api()->getJson('/api/v1/sst/afastamentos')->json('data.0.cid'));
        $api()->getJson('/api/v1/sst/exames')->assertOk();
        $this->assertSame('Metalúrgica Teste', $api()->getJson('/api/v1/sst/empresas')->json('data.0.name'));

        // Espaço de documentos do plano (1 MB): o envio que passa do limite é recusado
        Cache::flush();
        $this->actingAs($admin)->post('/api/storage/sst-docs/upload', ['path' => $t.'/laudos/a.pdf', 'file' => UploadedFile::fake()->createWithContent('a.pdf', '%PDF-1.4 '.str_repeat('x', 700 * 1024))],
            ['Accept' => 'application/json'])->assertOk();
        $this->actingAs($admin)->post('/api/storage/sst-docs/upload', ['path' => $t.'/laudos/b.pdf', 'file' => UploadedFile::fake()->createWithContent('b.pdf', '%PDF-1.4 '.str_repeat('x', 500 * 1024))],
            ['Accept' => 'application/json'])->assertStatus(413);
        $st = $fn(['action' => 'overview'])->json('storage');
        $this->assertSame(1024 * 1024, $st['limit']);
        $this->assertGreaterThan(700 * 1024, $st['used']);
    }
}
