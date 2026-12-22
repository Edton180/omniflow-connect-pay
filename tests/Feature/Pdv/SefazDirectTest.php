<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Fiscal\Sefaz\SefazCertificate;
use App\Services\Fiscal\SefazDriver;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\PdvService;
use App\Support\MediaStorage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use NFePHP\Common\Exception\SoapException;
use NFePHP\Common\Soap\SoapFake;
use Tests\TestCase;

/** Emissão direta na SEFAZ: a SEFAZ é simulada e o certificado é gerado na hora (autoassinado). */
class SefazDirectTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private Viewer $admin;

    private FakeSefaz $sefaz;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['queue.default' => 'sync', 'evolution-go.media_disk' => 'public']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Camiseta', 'unit_price' => 15, 'stock_quantity' => 10, 'is_active' => true, 'ncm' => '6109.10.00', 'sku' => 'CAM1']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Op', 'email' => $this->admin->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Operador']);
        DB::table('fiscal_config')->insert([
            'id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-95', 'inscricao_estadual' => '111111111111',
            'razao_social' => 'LOJA TESTE LTDA', 'nome_fantasia' => 'Loja', 'nfe_provider' => 'sefaz_direto', 'ambiente' => 'homologacao',
            'is_active' => true, 'regime_tributario' => 'simples_nacional', 'codigo_municipio_ibge' => '3550308',
            'csc_token' => 'GPB0JBWLUR6HWFTVEAS6RJ69GPCROFPBBB8G', 'csc_id' => '000001', 'serie_nfce' => 1, 'numero_nfce' => 10,
            'endereco' => json_encode(['street' => 'Rua A', 'number' => '10', 'neighborhood' => 'Centro', 'city' => 'São Paulo', 'state' => 'SP', 'zip_code' => '01001-000']),
        ]);
        app(SefazCertificate::class)->store($this->tenant, base64_encode($this->pfx()), 'segredo');
        $this->sefaz = new FakeSefaz;
        $this->app->bind(SefazDriver::class, function ($app) {
            $d = $app->build(SefazDriver::class);
            $d->soap = $this->sefaz;

            return $d;
        });
    }

    /** Certificado A1 autoassinado, só para o teste. */
    private function pfx(): string
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        $csr = openssl_csr_new(['commonName' => 'LOJA TESTE LTDA:12345678000195', 'countryName' => 'BR'], $key);
        $x509 = openssl_csr_sign($csr, null, $key, 365);
        openssl_pkcs12_export($x509, $out, $key, 'segredo');

        return $out;
    }

    private function sale(int $qty = 2): array
    {
        return app(PdvService::class)->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'discount' => 0,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => $qty, 'unit_price' => 15]],
            'payments' => [['method' => 'cash', 'amount' => 50]],
        ]);
    }

    public function test_certificado_fica_criptografado_e_a_tela_ve_so_titular_e_validade(): void
    {
        $row = DB::table('fiscal_config')->where('tenant_id', $this->tenant)->first();
        $this->assertStringNotContainsString('segredo', (string) $row->sefaz_certificado_senha);
        $this->assertSame('LOJA TESTE LTDA:12345678000195', $row->certificado_titular);
        $this->assertNotNull($row->certificado_validade);

        $this->expectException(InvalidArgumentException::class);
        app(SefazCertificate::class)->store($this->tenant, base64_encode($this->pfx()), 'senha-errada');
    }

    public function test_nfce_autorizada_gera_xml_danfce_e_numero_e_nao_reemite(): void
    {
        $sale = $this->sale();
        $f = app(FiscalService::class)->issue($sale['id']);

        $this->assertSame('autorizado', $f['status'], $f['mensagem'] ?? '');
        $this->assertSame('sefaz_direto', $f['provider']);
        $this->assertSame('10', $f['numero']);
        $this->assertSame(44, strlen($f['chave']));
        $this->assertNotEmpty($f['protocolo']);
        $this->assertStringContainsString('/files/notas-fiscais/'.$this->tenant.'/nfce/', $f['danfe_url']);
        $pdf = MediaStorage::disk()->get(MediaStorage::localPath($f['danfe_url']));
        $this->assertStringStartsWith('%PDF', $pdf);
        $xml = MediaStorage::disk()->get(MediaStorage::localPath($f['xml_url']));
        $this->assertStringContainsString('<nfeProc', $xml);
        $this->assertStringContainsString('<CSOSN>102</CSOSN>', $xml);
        $this->assertStringContainsString('<qrCode>', $xml);
        $this->assertSame(11, (int) DB::table('fiscal_config')->where('tenant_id', $this->tenant)->value('numero_nfce'));

        app(FiscalService::class)->issue($sale['id']);
        $this->assertSame(1, $this->sefaz->count('enviNFe'));
    }

    public function test_rejeicao_reaproveita_o_numero_e_sefaz_fora_do_ar_vira_contingencia_offline(): void
    {
        $sale = $this->sale();
        $this->sefaz->mode = 'reject';
        $f = app(FiscalService::class)->issue($sale['id']);
        $this->assertSame('erro_autorizacao', $f['status']);
        $this->assertStringContainsString('[778]', $f['mensagem']);

        // SEFAZ fora do ar: a NFC-e sai em contingência com o mesmo número e DANFCE na hora
        $this->sefaz->mode = 'down';
        $f = app(FiscalService::class)->issue($sale['id']);
        $this->assertSame('contingencia', $f['status']);
        $this->assertSame('10', $f['numero']);
        $this->assertSame('9', substr($f['chave'], 34, 1));
        $this->assertNotEmpty($f['danfe_url']);

        // SEFAZ voltou: o reenvio automático transmite a mesma nota
        $this->sefaz->mode = 'ok';
        $out = app(FiscalService::class)->retryPending();
        $this->assertSame(1, $out['autorizadas']);
        $f = json_decode((string) DB::table('service_orders')->where('id', $sale['id'])->value('fiscal_data'), true);
        $this->assertSame('autorizado', $f['status']);
        $this->assertSame('9', substr($f['chave'], 34, 1));
    }

    public function test_nfe_com_resposta_perdida_fica_pendente_e_o_reenvio_acha_a_nota_pela_chave(): void
    {
        Http::fake(['viacep.com.br/*' => Http::response(['ibge' => '3304557'])]);
        $sale = $this->sale();
        $dest = ['nome' => 'Cliente', 'logradouro' => 'Rua B', 'numero' => '5', 'bairro' => 'Centro', 'municipio' => 'Rio de Janeiro', 'uf' => 'RJ', 'cep' => '20010-000'];
        // A SEFAZ autorizou, mas a resposta não chegou: NF-e não tem contingência offline
        $this->sefaz->mode = 'lost';
        $f = app(FiscalService::class)->issue($sale['id'], '12345678909', 'nfe', $dest);
        $this->assertSame('pendente_comunicacao', $f['status']);

        // SEFAZ ainda fora do ar também na consulta: o reenvio automático não quebra, a nota segue pendente
        $this->sefaz->mode = 'down';
        $this->assertSame(1, app(FiscalService::class)->retryPending()['pendentes']);

        $this->sefaz->mode = 'ok';
        $f = app(FiscalService::class)->issue($sale['id'], '12345678909', 'nfe', $dest);
        $this->assertSame('autorizado', $f['status'], $f['mensagem'] ?? '');
        $this->assertSame(1, $this->sefaz->count('enviNFe'));
        $this->assertSame(2, $this->sefaz->count('consSitNFe'));
    }

    public function test_cancelamento_carta_de_correcao_e_inutilizacao_direto_na_sefaz(): void
    {
        $sale = $this->sale();
        $fiscal = app(FiscalService::class);
        $fiscal->issue($sale['id']);
        $f = $fiscal->cancel($sale['id'], 'Cliente desistiu da compra no caixa');
        $this->assertSame('cancelado', $f['status']);
        $this->assertSame(1, $this->sefaz->count('110111'));

        $d = $fiscal->disable($this->tenant, null, 'nfce', '1', 20, 22, 'Numeracao pulada por falha no sistema');
        $this->assertSame('autorizado', $d['status']);
        $this->assertNotEmpty($d['xml_url']);
    }

    public function test_nfe_modelo_55_acha_o_codigo_ibge_do_destinatario_pelo_cep(): void
    {
        Http::fake(['viacep.com.br/*' => Http::response(['ibge' => '3304557'])]);
        $sale = $this->sale();
        $f = app(FiscalService::class)->issue($sale['id'], '12345678909', 'nfe', [
            'nome' => 'Cliente', 'logradouro' => 'Rua B', 'numero' => '5', 'bairro' => 'Centro', 'municipio' => 'Rio de Janeiro', 'uf' => 'RJ', 'cep' => '20010-000',
        ]);
        $this->assertSame('autorizado', $f['status'], $f['mensagem'] ?? '');
        $xml = MediaStorage::disk()->get(MediaStorage::localPath($f['xml_url']));
        $this->assertStringContainsString('<cMun>3304557</cMun>', $xml);
        $this->assertStringContainsString('<idDest>2</idDest>', $xml);
        $this->assertStringContainsString('<CFOP>6102</CFOP>', $xml);

        $c = app(FiscalService::class)->correct($sale['id'], 'Corrige o complemento do endereço de entrega.');
        $this->assertSame('autorizado', $c['cartas_correcao'][0]['status']);
    }

    public function test_regime_normal_exige_cst_de_dois_digitos(): void
    {
        DB::table('fiscal_config')->where('tenant_id', $this->tenant)->update(['regime_tributario' => 'lucro_presumido']);
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('CST 102');
        app(FiscalService::class)->issue($this->sale()['id']);
    }

    public function test_teste_de_conexao_mostra_a_sefaz_e_a_validade_do_certificado(): void
    {
        $r = app(FiscalService::class)->test($this->tenant);
        $this->assertTrue($r['ok']);
        $this->assertStringContainsString('SEFAZ SP em operação', $r['message']);
    }
}

/** SEFAZ simulada: responde cada serviço como a de verdade, sem rede. */
class FakeSefaz extends SoapFake
{
    public string $mode = 'ok';

    public array $sent = [];

    /** Notas que a SEFAZ autorizou (chave => digest), para a consulta. */
    public array $authorized = [];

    public function send($url, $operation = '', $action = '', $soapver = 2, $parameters = [], $namespaces = [], $request = '', $soapheader = null)
    {
        $this->sent[] = $request;
        $ns = 'xmlns="http://www.portalfiscal.inf.br/nfe"';
        if (str_contains($request, '<consStatServ')) {
            return "<retConsStatServ $ns versao=\"4.00\"><tpAmb>2</tpAmb><verAplic>T</verAplic><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo><cUF>35</cUF></retConsStatServ>";
        }
        preg_match('/Id="NFe(\d{44})"/', $request, $k);
        $key = $k[1] ?? '';
        preg_match('#<DigestValue>([^<]+)</DigestValue>#', $request, $d);
        if (str_contains($request, '<enviNFe')) {
            if ($this->mode === 'lost') {
                $this->authorized[$key] = $d[1];
            }
            if ($this->mode === 'down' || $this->mode === 'lost') {
                throw SoapException::soapFault('Timeout', 0);
            }
            $stat = $this->mode === 'reject' ? ['778', 'Rejeicao: Informado NCM inexistente'] : ['100', 'Autorizado o uso da NF-e'];

            return "<retEnviNFe $ns versao=\"4.00\"><tpAmb>2</tpAmb><verAplic>T</verAplic><cStat>104</cStat><xMotivo>Lote processado</xMotivo><cUF>35</cUF>"
                ."<protNFe versao=\"4.00\"><infProt><tpAmb>2</tpAmb><verAplic>T</verAplic><chNFe>$key</chNFe><dhRecbto>2026-12-22T10:00:00-03:00</dhRecbto>"
                ."<nProt>135260000000001</nProt><digVal>{$d[1]}</digVal><cStat>{$stat[0]}</cStat><xMotivo>{$stat[1]}</xMotivo></infProt></protNFe></retEnviNFe>";
        }
        if (str_contains($request, '<consSitNFe')) {
            if ($this->mode === 'down') {
                throw SoapException::soapFault('Timeout', 0);
            }
            preg_match('#<chNFe>(\d{44})</chNFe>#', $request, $c);
            if (isset($this->authorized[$c[1]])) {
                return "<retConsSitNFe $ns versao=\"4.00\"><tpAmb>2</tpAmb><verAplic>T</verAplic><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo><cUF>35</cUF><chNFe>{$c[1]}</chNFe>"
                    ."<protNFe versao=\"4.00\"><infProt><tpAmb>2</tpAmb><verAplic>T</verAplic><chNFe>{$c[1]}</chNFe><dhRecbto>2026-12-22T10:00:00-03:00</dhRecbto>"
                    ."<nProt>135260000000009</nProt><digVal>{$this->authorized[$c[1]]}</digVal><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></retConsSitNFe>";
            }

            return "<retConsSitNFe $ns versao=\"4.00\"><tpAmb>2</tpAmb><verAplic>T</verAplic><cStat>217</cStat><xMotivo>Rejeicao: NF-e nao consta na base de dados da SEFAZ</xMotivo><cUF>35</cUF></retConsSitNFe>";
        }
        if (str_contains($request, '<envEvento')) {
            preg_match('#<idLote>(\d+)</idLote>#', $request, $l);
            preg_match('#<tpEvento>(\d+)</tpEvento>#', $request, $t);
            preg_match('#<chNFe>(\d{44})</chNFe>#', $request, $c);

            return "<retEnvEvento $ns versao=\"1.00\"><idLote>{$l[1]}</idLote><tpAmb>2</tpAmb><verAplic>T</verAplic><cOrgao>35</cOrgao><cStat>128</cStat><xMotivo>Lote de Evento Processado</xMotivo>"
                .'<retEvento versao="1.00"><infEvento><tpAmb>2</tpAmb><verAplic>T</verAplic><cOrgao>35</cOrgao><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo>'
                ."<chNFe>{$c[1]}</chNFe><tpEvento>{$t[1]}</tpEvento><xEvento>Evento</xEvento><nSeqEvento>1</nSeqEvento><dhRegEvento>2026-12-22T10:00:00-03:00</dhRegEvento><nProt>135260000000002</nProt></infEvento></retEvento></retEnvEvento>";
        }
        if (str_contains($request, '<inutNFe')) {
            return "<retInutNFe $ns versao=\"4.00\"><infInut><tpAmb>2</tpAmb><verAplic>T</verAplic><cStat>102</cStat><xMotivo>Inutilizacao de numero homologado</xMotivo><cUF>35</cUF><ano>26</ano><CNPJ>12345678000195</CNPJ><mod>65</mod><serie>1</serie><nNFIni>20</nNFIni><nNFFin>22</nNFFin><dhRecbto>2026-12-22T10:00:00-03:00</dhRecbto><nProt>135260000000003</nProt></infInut></retInutNFe>";
        }

        return '';
    }

    public function count(string $needle): int
    {
        return count(array_filter($this->sent, fn ($r) => str_contains($r, $needle)));
    }
}
