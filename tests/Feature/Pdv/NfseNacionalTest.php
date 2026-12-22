<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Fiscal\Sefaz\SefazCertificate;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use Tests\TestCase;

/** NFS-e pela Sefin Nacional: a API do governo é simulada e o certificado é autoassinado. */
class NfseNacionalTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = '35503082212345678000195000000000000726120000000017';

    private string $tenant;

    private string $store;

    private string $service;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['queue.default' => 'sync', 'evolution-go.media_disk' => 'public']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Studio', 'slug' => 'st-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        // Serviço: sem NCM, com NBS.
        $this->service = Schema::newId();
        DB::table('products')->insert(['id' => $this->service, 'tenant_id' => $this->tenant, 'name' => 'Corte', 'unit_price' => 80, 'stock_quantity' => 0, 'is_active' => true, 'nbs' => '1.2501.10.00']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Op', 'email' => $this->admin->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Operador']);
        DB::table('fiscal_config')->insert([
            'id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-95', 'razao_social' => 'STUDIO TESTE LTDA',
            'nfe_provider' => 'sefaz_direto', 'ambiente' => 'homologacao', 'is_active' => true, 'regime_tributario' => 'simples_nacional',
            'codigo_municipio_ibge' => '3550308', 'inscricao_municipal' => '1234567', 'nfse_ctribnac' => '060101', 'serie_nfse' => 1, 'numero_nfse' => 1,
            'endereco' => json_encode(['street' => 'Rua A', 'number' => '10', 'neighborhood' => 'Centro', 'city' => 'São Paulo', 'state' => 'SP', 'zip_code' => '01001-000']),
        ]);
        app(SefazCertificate::class)->store($this->tenant, base64_encode($this->pfx()), 'segredo');
    }

    private function pfx(): string
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        $csr = openssl_csr_new(['commonName' => 'STUDIO TESTE LTDA:12345678000195', 'countryName' => 'BR'], $key);
        $x509 = openssl_csr_sign($csr, null, $key, 365);
        openssl_pkcs12_export($x509, $out, $key, 'segredo');

        return $out;
    }

    private function sale(): array
    {
        return app(PdvService::class)->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'discount' => 0,
            'items' => [['product_id' => $this->service, 'description' => 'Corte', 'quantity' => 1, 'unit_price' => 80]],
            'payments' => [['method' => 'cash', 'amount' => 80]],
        ]);
    }

    private function nfseXml(): string
    {
        return base64_encode(gzencode('<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infNFSe Id="NFS'.self::KEY.'"><nNFSe>17</nNFSe></infNFSe></NFSe>'));
    }

    private static function unpack(string $b64): string
    {
        return (string) gzdecode(base64_decode($b64));
    }

    public function test_nfse_sai_direto_na_sefin_com_dps_assinada_xml_e_danfse(): void
    {
        Http::fake([
            'sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse' => Http::response(['chaveAcesso' => self::KEY, 'nfseXmlGZipB64' => $this->nfseXml(), 'alertas' => []], 201),
            'adn.producaorestrita.nfse.gov.br/danfse/*' => Http::response('%PDF-1.4 danfse', 200, ['Content-Type' => 'application/pdf']),
        ]);
        $sale = $this->sale();
        $f = app(FiscalService::class)->issue($sale['id'], '123.456.789-09', 'nfse', ['nome' => 'Maria Cliente']);

        $this->assertSame('autorizado', $f['status'], $f['mensagem'] ?? '');
        $this->assertSame(self::KEY, $f['chave']);
        $this->assertSame('17', $f['numero']);
        $this->assertNotEmpty($f['danfe_url']);
        $this->assertNotEmpty($f['xml_url']);

        $sent = Http::recorded(fn (Request $r) => str_ends_with($r->url(), '/SefinNacional/nfse'))->first()[0];
        $dps = self::unpack($sent['dpsXmlGZipB64']);
        $this->assertStringContainsString('Id="DPS'.'3550308'.'2'.'12345678000195'.'00001'.'000000000000001"', $dps);
        $this->assertStringContainsString('<tpAmb>2</tpAmb>', $dps);
        $this->assertStringContainsString('<dCompet>'.now()->setTimezone('America/Sao_Paulo')->subMinute()->format('Y-m-d').'</dCompet>', $dps);
        $this->assertStringContainsString('<IM>1234567</IM>', $dps);
        $this->assertStringContainsString('<opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN>', $dps);
        $this->assertStringContainsString('<CPF>12345678909</CPF><xNome>Maria Cliente</xNome>', $dps);
        $this->assertStringContainsString('<cTribNac>060101</cTribNac>', $dps);
        $this->assertStringContainsString('<cNBS>125011000</cNBS>', $dps);
        $this->assertStringContainsString('<vServ>80.00</vServ>', $dps);
        $this->assertStringContainsString('rsa-sha256', $dps);

        // Consultar de novo não reenvia a DPS.
        app(FiscalService::class)->issue($sale['id'], null, 'nfse');
        $this->assertCount(1, Http::recorded(fn (Request $r) => $r->method() === 'POST'));
    }

    public function test_competencia_e_o_dia_do_servico_e_nao_o_da_emissao(): void
    {
        Http::fake(['sefin.producaorestrita.nfse.gov.br/*' => Http::response(['erros' => [['Codigo' => 'E0000', 'Descricao' => 'x']]], 400)]);
        $sale = $this->sale();
        DB::table('service_orders')->where('id', $sale['id'])->update(['created_at' => now()->subDays(40), 'completed_at' => now()->subDays(35)]);
        app(FiscalService::class)->issue($sale['id'], null, 'nfse');

        $dps = self::unpack(Http::recorded()->first()[0]['dpsXmlGZipB64']);
        $this->assertStringContainsString('<dCompet>'.now()->subDays(35)->setTimezone('America/Sao_Paulo')->format('Y-m-d').'</dCompet>', $dps);
    }

    public function test_recusa_da_sefin_vira_mensagem_com_o_codigo(): void
    {
        Http::fake(['sefin.producaorestrita.nfse.gov.br/*' => Http::response(['erros' => [['Codigo' => 'E0310', 'Descricao' => 'Código de tributação nacional inexistente.']]], 400)]);
        $f = app(FiscalService::class)->issue($this->sale()['id'], null, 'nfse');

        $this->assertSame('erro_autorizacao', $f['status']);
        $this->assertStringContainsString('E0310: Código de tributação nacional inexistente.', $f['mensagem']);
    }

    public function test_resposta_perdida_consulta_a_dps_antes_de_reenviar(): void
    {
        $online = false;
        Http::fake(function (Request $r) use (&$online) {
            if (! $online) {
                return Http::failedConnection();
            }

            return match (true) {
                str_contains($r->url(), '/SefinNacional/dps/') => Http::response(['chaveAcesso' => self::KEY], 200),
                str_contains($r->url(), '/SefinNacional/nfse/') => Http::response(['nfseXmlGZipB64' => $this->nfseXml()], 200),
                default => Http::response('', 503),
            };
        });
        $sale = $this->sale();
        $f = app(FiscalService::class)->issue($sale['id'], null, 'nfse');
        $this->assertSame('pendente_comunicacao', $f['status']);

        // A nota tinha sido gerada: o reenvio acha pela DPS e não manda de novo.
        $online = true;
        $posts = Http::recorded(fn (Request $r) => $r->method() === 'POST')->count();
        app(FiscalService::class)->retryPending(10, $this->tenant);
        $f = json_decode((string) DB::table('service_orders')->where('id', $sale['id'])->value('fiscal_data'), true);

        $this->assertSame('autorizado', $f['status'], $f['mensagem'] ?? '');
        $this->assertSame(self::KEY, $f['chave']);
        $this->assertSame($posts, Http::recorded(fn (Request $r) => $r->method() === 'POST')->count());
    }

    public function test_cancelamento_vai_como_evento_assinado(): void
    {
        Http::fake([
            'sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse' => Http::response(['chaveAcesso' => self::KEY, 'nfseXmlGZipB64' => $this->nfseXml()], 201),
            'sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse/*/eventos' => Http::response(['eventoXmlGZipB64' => base64_encode(gzencode('<evento/>'))], 201),
            'adn.producaorestrita.nfse.gov.br/*' => Http::response('', 404),
        ]);
        $sale = $this->sale();
        app(FiscalService::class)->issue($sale['id'], null, 'nfse');
        $f = app(FiscalService::class)->cancel($sale['id'], 'Serviço lançado em duplicidade');

        $this->assertSame('cancelado', $f['status'], $f['mensagem'] ?? '');
        $sent = Http::recorded(fn (Request $r) => str_ends_with($r->url(), '/eventos'))->first()[0];
        $event = self::unpack($sent['pedidoRegistroEventoXmlGZipB64']);
        $this->assertStringContainsString('Id="PRE'.self::KEY.'101101"', $event);
        $this->assertStringContainsString('<xDesc>Cancelamento de NFS-e</xDesc>', $event);
        $this->assertStringContainsString('<xMotivo>Serviço lançado em duplicidade</xMotivo>', $event);
    }

    public function test_sem_codigo_do_servico_avisa_antes_de_enviar(): void
    {
        Http::fake();
        DB::table('fiscal_config')->where('tenant_id', $this->tenant)->update(['nfse_ctribnac' => null]);

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('código de tributação nacional');
        try {
            app(FiscalService::class)->issue($this->sale()['id'], null, 'nfse');
        } finally {
            Http::assertNothingSent();
        }
    }
}
