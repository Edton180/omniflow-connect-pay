<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\AI;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\AiAgentsFunction;
use App\Functions\FunctionException;
use App\Functions\KnowledgeImport;
use App\Services\AI\AiAssistant;
use App\Services\AI\KnowledgeFiles;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
use ZipArchive;

/** Base de conhecimento com arquivos (PDF, Word, TXT) e tabelas (CSV, Excel). */
class KnowledgeFilesTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer(Schema::newId());
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
    }

    private function fn(string $class, string $name, array $body, ?Viewer $viewer = null): array
    {
        $req = HttpRequest::create('/', 'POST', $body + ['tenant_id' => $this->tenant]);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', $name);
        $req->setRouteResolver(fn () => $route);

        return app($class)->handle($req, $viewer ?? $this->admin);
    }

    private function import(string $file, string $bytes, string $category = '', bool $text = false): array
    {
        return $this->fn(KnowledgeImport::class, 'knowledge-import', ['file_name' => $file, 'category' => $category]
            + ($text ? ['text' => $bytes] : ['content_base64' => base64_encode($bytes)]));
    }

    private function zip(array $files): string
    {
        $tmp = tempnam(sys_get_temp_dir(), 'z');
        $zip = new ZipArchive;
        $zip->open($tmp, ZipArchive::OVERWRITE);
        foreach ($files as $n => $c) {
            $zip->addFromString($n, $c);
        }
        $zip->close();
        $bytes = file_get_contents($tmp);
        unlink($tmp);

        return $bytes;
    }

    public function test_tabelas_e_arquivos_entram_so_no_que_combina_com_a_conversa(): void
    {
        $csv = "\xEF\xBB\xBFProduto;Preço;Estoque\nCafé torrado 500g;R$ 32,90;12\nChá de hibisco;R$ 18,00;0\nPão de queijo congelado;R$ 25,00;40\n";
        $t = $this->import('Tabela de preços.csv', $csv, 'Vendas')['item'];
        $this->assertSame(['type' => 'table', 'rows' => 3], array_intersect_key($t, ['type' => 1, 'rows' => 1]));
        $this->assertSame(['Produto', 'Preço', 'Estoque'], $t['columns']);

        $xlsx = $this->zip([
            'xl/sharedStrings.xml' => '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Cidade</t></si><si><t>Taxa</t></si><si><t>Campinas</t></si></sst>',
            'xl/worksheets/sheet1.xml' => '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
                .'<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
                .'<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>9.5</v></c></row></sheetData></worksheet>',
        ]);
        $this->assertSame(1, $this->import('Entrega.xlsx', $xlsx, 'Vendas')['item']['rows']);

        $docx = $this->zip(['word/document.xml' => '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Política de trocas</w:t></w:r></w:p>'
            .'<w:p><w:r><w:t>Trocas em até 7 dias com a nota fiscal.</w:t></w:r></w:p></w:body></w:document>']);
        $this->assertSame('file', $this->import('Trocas.docx', $docx, 'Suporte')['item']['type']);
        $this->import('Manual.pdf', "Garantia da cafeteira: 12 meses contra defeito de fabricação.\n\nLimpeza: use água e vinagre.", 'Suporte', true);

        $kb = app(AiAssistant::class);
        $ctx = $kb->knowledge($this->tenant, 40, 'Quanto custa o torrado? Entrega em Campinas?');
        $this->assertStringContainsString('Produto: Café torrado 500g; Preço: R$ 32,90; Estoque: 12', $ctx);
        $this->assertStringContainsString('Cidade: Campinas; Taxa: 9.5', $ctx);
        $this->assertStringNotContainsString('hibisco', $ctx);
        $this->assertStringNotContainsString('Garantia', $ctx);

        $ctx = $kb->knowledge($this->tenant, 40, 'qual a garantia da cafeteira e a política de troca?', ['Suporte']);
        $this->assertStringContainsString('Garantia da cafeteira: 12 meses', $ctx);
        $this->assertStringContainsString('Trocas em até 7 dias', $ctx);
        $this->assertStringNotContainsString('Café torrado', $ctx);

        // apagar o item leva as linhas junto
        DB::table('ai_knowledge_base')->where('id', $t['id'])->delete();
        $this->assertSame(1, DB::table('ai_knowledge_rows')->count());
    }

    public function test_agente_usa_as_categorias_e_so_admin_envia(): void
    {
        $this->import('Preços.csv', "Produto,Preço\nBolo de cenoura,R$ 40\n", 'Vendas');
        $this->import('Interno.csv', "Produto,Custo\nBolo de cenoura,R$ 12\n", 'Interno');
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk', 'is_active' => true]);
        Http::fake(['api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => '{"reply": "R$ 40", "handoff": false}']]]])]);
        $agent = $this->fn(AiAgentsFunction::class, 'ai-agents', ['action' => 'save', 'agent' => ['name' => 'Bia', 'knowledge_categories' => ['Vendas']]])['agent'];
        $this->assertSame(['Vendas'], $agent['knowledge_categories']);
        $this->fn(AiAgentsFunction::class, 'ai-agents', ['action' => 'test', 'id' => $agent['id'], 'messages' => [['role' => 'cliente', 'text' => 'Quanto é o bolo de cenoura?']]]);
        Http::assertSent(fn (Request $r) => str_contains($r['messages'][0]['content'], 'Preço: R$ 40') && ! str_contains($r['messages'][0]['content'], 'Custo'));

        foreach ([[$this->import(...), ['x.exe', 'MZ'], 'Formato'], [fn () => $this->import('vazio.pdf', 'ab', '', true), [], 'texto']] as [$fn, $args, $why]) {
            try {
                $fn(...$args);
                $this->fail('Devia recusar');
            } catch (FunctionException $e) {
                $this->assertStringContainsString($why, $e->getMessage());
            }
        }
        $user = new Viewer(Schema::newId());
        $user->tenantIds = [$this->tenant];
        $this->expectException(FunctionException::class);
        $this->fn(KnowledgeImport::class, 'knowledge-import', ['file_name' => 'a.txt', 'content_base64' => base64_encode('texto qualquer de teste aqui')], $user);
    }

    public function test_zip_que_estoura_ao_descompactar_e_recusado(): void
    {
        $bomb = $this->zip(['word/document.xml' => str_repeat('a', 41 * 1024 * 1024)]);
        $this->assertLessThan(8 * 1024 * 1024, strlen($bomb));
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('descompactado');
        KnowledgeFiles::parse('Bomba.docx', $bomb);
    }
}
