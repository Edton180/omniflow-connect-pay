<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Services\Pdv\FiscalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Tests\TestCase;

/** Carta de correção (CC-e) e inutilização de numeração, pela Focus NFe e pela Webmania. */
class FiscalEventsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function config(string $provider): void
    {
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-23', 'nfe_provider' => $provider,
            'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true,
            'webmania_consumer_key' => 'a', 'webmania_consumer_secret' => 'b', 'webmania_access_token' => 'c', 'webmania_access_token_secret' => 'd']);
    }

    private function order(array $fiscal): string
    {
        $id = Schema::newId();
        DB::table('service_orders')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'title' => 'Venda', 'order_number' => 1, 'status' => 'completed',
            'fiscal_data' => json_encode($fiscal)]);

        return $id;
    }

    public function test_carta_de_correcao_pela_focus_nfe(): void
    {
        $this->config('focus_nfe');
        Http::fake(['homologacao.focusnfe.com.br/v2/nfe/*/carta_correcao' => Http::response([
            'status' => 'autorizado', 'mensagem_sefaz' => 'Evento registrado', 'numero_carta_correcao' => 1,
            'caminho_xml_carta_correcao' => '/arquivos/cce.xml', 'caminho_pdf_carta_correcao' => '/arquivos/cce.pdf',
        ])]);
        $id = $this->order(['provider' => 'focus_nfe', 'modelo' => 'nfe', 'ref' => 'ofnfe-x', 'status' => 'autorizado']);

        $f = app(FiscalService::class)->correct($id, "Endereço de entrega correto:\n Rua das Flores, 10");

        $this->assertSame('autorizado', $f['status']);
        $this->assertCount(1, $f['cartas_correcao']);
        $this->assertSame('https://homologacao.focusnfe.com.br/arquivos/cce.pdf', $f['cartas_correcao'][0]['pdf_url']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v2/nfe/ofnfe-x/carta_correcao')
            && $r->data() === ['correcao' => 'Endereço de entrega correto: Rua das Flores, 10']);
    }

    public function test_carta_de_correcao_pela_webmania_e_recusa_registrada(): void
    {
        $this->config('webmania');
        Http::fake(['webmania.com.br/api/1/nfe/cartacorrecao/' => Http::sequence()
            ->push(['uuid' => 'u1', 'status' => 'aprovado', 'evento' => '1', 'modelo' => 'cce', 'xml' => 'https://x/xmlcce/u1/', 'dacce' => 'https://x/dacce/u1/'])
            ->push(['error' => 'Correção com caracteres inválidos'])]);
        $id = $this->order(['provider' => 'webmania', 'modelo' => 'nfe', 'chave' => str_repeat('3', 44), 'status' => 'autorizado']);

        $f = app(FiscalService::class)->correct($id, 'Peso bruto correto: 12,5 kg');
        $this->assertSame('https://x/dacce/u1/', $f['cartas_correcao'][0]['pdf_url']);
        Http::assertSent(fn (Request $r) => $r->data()['chave'] === str_repeat('3', 44) && $r->data()['evento'] === 1 && $r->data()['ambiente'] === 2);

        try {
            app(FiscalService::class)->correct($id, 'Volume correto: 3 caixas');
            $this->fail('A recusa da SEFAZ precisava ser avisada.');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('caracteres inválidos', $e->getMessage());
        }
        $saved = json_decode((string) DB::table('service_orders')->where('id', $id)->value('fiscal_data'), true);
        $this->assertCount(2, $saved['cartas_correcao']);
        $this->assertSame('erro_autorizacao', $saved['cartas_correcao'][1]['status']);
    }

    public function test_carta_de_correcao_so_para_nfe_autorizada(): void
    {
        $this->config('focus_nfe');
        Http::fake();
        $nfce = $this->order(['provider' => 'focus_nfe', 'modelo' => 'nfce', 'status' => 'autorizado']);
        try {
            app(FiscalService::class)->correct($nfce, 'Texto com mais de quinze letras');
            $this->fail();
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('só existe para NF-e', $e->getMessage());
        }
        $rejeitada = $this->order(['provider' => 'focus_nfe', 'modelo' => 'nfe', 'status' => 'erro_autorizacao']);
        $this->expectExceptionMessage('Só nota autorizada');
        app(FiscalService::class)->correct($rejeitada, 'Texto com mais de quinze letras');
        Http::assertNothingSent();
    }

    public function test_inutilizacao_pela_focus_nfe_e_pela_webmania(): void
    {
        $this->config('focus_nfe');
        Http::fake([
            'homologacao.focusnfe.com.br/v2/nfce/inutilizacao' => Http::response(['status' => 'autorizado', 'mensagem_sefaz' => 'Inutilização homologada', 'caminho_xml' => '/inut.xml']),
            'webmania.com.br/api/1/nfe/inutilizar/' => Http::response(['xml' => 'https://x/xmlnfe/inut/', 'log' => []]),
        ]);
        $svc = app(FiscalService::class);

        $r = $svc->disable($this->tenant, null, 'nfce', '1', 101, 109, 'Falha no sistema pulou a numeração');
        $this->assertSame('autorizado', $r['status']);
        Http::assertSent(fn (Request $q) => str_ends_with($q->url(), '/v2/nfce/inutilizacao') && $q->data()['cnpj'] === '12345678000123'
            && $q->data()['numero_inicial'] === '101' && $q->data()['numero_final'] === '109');

        DB::table('fiscal_config')->where('tenant_id', $this->tenant)->update(['nfe_provider' => 'webmania']);
        $svc->disable($this->tenant, null, 'nfe', '1', 55, 55, 'Nota rejeitada que não será reemitida');
        Http::assertSent(fn (Request $q) => $q->method() === 'PUT' && ($q->data()['sequencia'] ?? null) === '55' && $q->data()['modelo'] === 1);

        $this->assertCount(2, $svc->disablements($this->tenant));

        $this->expectExceptionMessage('igual ou maior');
        $svc->disable($this->tenant, null, 'nfe', '1', 10, 5, 'Justificativa comprida o bastante');
    }
}
