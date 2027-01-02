<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\FiscalRtc;
use App\Functions\FunctionException;
use App\Services\Fiscal\Rtc\TaxEstimator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Estimativa de CBS/IBS pela Calculadora de Tributos da Receita Federal. */
class ReformaTributariaTest extends TestCase
{
    use RefreshDatabase;

    private const URL = 'http://rtc.test/api';

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-27 12:00:00'); // em 2027 a calculadora passa a exigir as alíquotas nominais
        config(['services.rtc.url' => self::URL]);
        Cache::flush();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function config(array $extra = []): void
    {
        DB::table('fiscal_config')->insert($extra + ['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'regime_tributario' => 'lucro_presumido',
            'codigo_municipio_ibge' => '3550308', 'endereco' => json_encode(['state' => 'sp'])]);
    }

    private function product(array $data): string
    {
        $id = Schema::newId();
        DB::table('products')->insert($data + ['id' => $id, 'tenant_id' => $this->tenant, 'name' => 'Produto', 'unit_price' => 10, 'is_active' => true]);

        return $id;
    }

    private function fakeCalculator(array $objetos = []): void
    {
        Http::fake([
            'rtc.test/api/calculadora/dados-abertos/versao' => Http::response(['versaoApp' => '1.7.3', 'versaoDb' => 'V0074']),
            'rtc.test/api/calculadora/observabilidade/regime-geral' => Http::response(['objetos' => $objetos, 'total' => []]),
        ]);
    }

    private function calc(int $n, string $cbs, string $ibsUf, string $ibsMun = '0.00'): array
    {
        return ['nObj' => $n, 'estadoItem' => 'CALCULADO', 'tribCalc' => ['IBSCBS' => ['gIBSCBS' => [
            'gIBSUF' => ['pIBSUF' => '0.10', 'vIBSUF' => $ibsUf], 'gIBSMun' => ['pIBSMun' => '0.00', 'vIBSMun' => $ibsMun],
            'vIBS' => number_format((float) $ibsUf + (float) $ibsMun, 2, '.', ''), 'gCBS' => ['pCBS' => '0.90', 'vCBS' => $cbs],
        ]]]];
    }

    public function test_simples_nacional_nao_usa_a_calculadora_do_regime_regular(): void
    {
        $this->config(['regime_tributario' => 'simples_nacional']);
        Http::fake();

        $e = app(TaxEstimator::class)->estimate($this->tenant, [['description' => 'X', 'quantity' => 1, 'unit_price' => 10]]);

        $this->assertFalse($e['applies']);
        Http::assertNothingSent();
    }

    public function test_sem_calculadora_configurada_explica_e_nao_trava(): void
    {
        config(['services.rtc.url' => '']);
        $this->config();

        $e = app(TaxEstimator::class)->estimate($this->tenant, [['description' => 'X', 'quantity' => 1, 'unit_price' => 10]]);

        $this->assertTrue($e['applies']);
        $this->assertFalse($e['ready']);
        $this->assertStringContainsString('não está configurada', $e['reason']);
    }

    public function test_pede_o_municipio_quando_falta(): void
    {
        $this->config(['codigo_municipio_ibge' => null]);
        $this->fakeCalculator();

        $e = app(TaxEstimator::class)->estimate($this->tenant, [['description' => 'X', 'quantity' => 1, 'unit_price' => 10]]);

        $this->assertFalse($e['ready']);
        $this->assertStringContainsString('código IBGE', $e['reason']);
    }

    public function test_estima_cbs_e_ibs_com_desconto_servico_e_item_sem_classificacao(): void
    {
        $this->config();
        $camiseta = $this->product(['ncm' => '6109.10.00', 'cclass_trib' => '000001', 'unit' => 'un']);
        $conserto = $this->product(['product_type' => 'service', 'nbs' => '1.2011.12.00', 'cclass_trib' => '000001']);
        $semClasse = $this->product(['ncm' => '22030000']);
        $this->fakeCalculator([$this->calc(1, '1.62', '0.18'), $this->calc(2, '0.81', '0.09')]);

        $e = app(TaxEstimator::class)->estimate($this->tenant, [
            ['product_id' => $camiseta, 'description' => 'Camiseta', 'quantity' => 2, 'unit_price' => 100, 'discount' => 0],
            ['product_id' => $conserto, 'description' => 'Conserto', 'quantity' => 1, 'unit_price' => 100, 'discount' => 0],
            ['product_id' => $semClasse, 'description' => 'Cerveja', 'quantity' => 1, 'unit_price' => 100],
        ], 40, '2026-12-11 10:00:00');

        $this->assertTrue($e['ready']);
        $this->assertSame(['base' => 270.0, 'cbs' => 2.43, 'ibs' => 0.27, 'ibs_uf' => 0.27, 'ibs_mun' => 0.0, 'total' => 2.7], $e['totals']);
        $this->assertSame('sem_classificacao', $e['items'][2]['status']);
        $this->assertCount(1, $e['warnings']);
        Http::assertSent(function (HttpRequest $r) {
            if (! str_ends_with($r->url(), '/observabilidade/regime-geral')) {
                return false;
            }
            $d = $r->data();
            $this->assertSame(3550308, $d['municipio']);
            $this->assertSame('SP', $d['uf']);
            $this->assertStringStartsWith('2026-12-11T10:00:00', $d['dhFatoGerador']);
            $this->assertCount(2, $d['itens']);
            // 400 de itens com 40 de desconto geral: cada item leva 90%
            $this->assertSame(['numero' => 1, 'cst' => '000', 'cClassTrib' => '000001', 'baseCalculo' => 180.0, 'ncm' => '61091000', 'quantidade' => 2.0, 'unidade' => 'UN'], $d['itens'][0]);
            $this->assertSame(['numero' => 2, 'cst' => '000', 'cClassTrib' => '000001', 'baseCalculo' => 90.0, 'nbs' => '120111200'], $d['itens'][1]);

            return true;
        });
    }

    public function test_classificacao_padrao_da_empresa_e_erro_da_calculadora_por_item(): void
    {
        $this->config(['cclass_trib_padrao' => '200035']);
        $carne = $this->product(['ncm' => '02013000']);
        $this->fakeCalculator([['nObj' => 1, 'estadoItem' => 'INCONSISTENCIA_ENTRADA', 'erros' => [['detail' => 'NCM de código 02013000 não vinculada']]]]);

        $e = app(TaxEstimator::class)->estimate($this->tenant, [['product_id' => $carne, 'description' => 'Carne', 'quantity' => 1, 'unit_price' => 80]]);

        $this->assertSame('erro', $e['items'][0]['status']);
        $this->assertSame('NCM de código 02013000 não vinculada', $e['items'][0]['message']);
        $this->assertSame(0.0, $e['totals']['total']);
        Http::assertSent(fn (HttpRequest $r) => ($r->data()['itens'][0]['cClassTrib'] ?? null) === '200035');
    }

    public function test_a_partir_de_2027_exige_e_envia_as_aliquotas_nominais(): void
    {
        $this->config();
        $p = $this->product(['ncm' => '61091000', 'cclass_trib' => '000001']);
        $this->fakeCalculator([['nObj' => 1, 'estadoItem' => 'CALCULO_SIMULADO', 'tribCalc' => ['IBSCBS' => ['gIBSCBS' => ['vIBS' => '1.00', 'gIBSUF' => ['vIBSUF' => '0.80'], 'gIBSMun' => ['vIBSMun' => '0.20'], 'gCBS' => ['vCBS' => '0.88']]]]]]);
        $item = [['product_id' => $p, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 10]];

        $sem = app(TaxEstimator::class)->estimate($this->tenant, $item, 0, '2027-02-01 10:00:00');
        $this->assertFalse($sem['ready']);
        $this->assertStringContainsString('2027', $sem['reason']);

        DB::table('fiscal_config')->where('tenant_id', $this->tenant)->update(['aliquota_cbs' => 8.8, 'aliquota_ibs_uf' => 8, 'aliquota_ibs_mun' => 2]);
        $com = app(TaxEstimator::class)->estimate($this->tenant, $item, 0, '2027-02-01 10:00:00');

        $this->assertTrue($com['ready']);
        $this->assertTrue($com['simulated']);
        $this->assertSame(1.88, $com['totals']['total']);
        Http::assertSent(fn (HttpRequest $r) => ($r->data()['itens'][0]['aliquotasNominais'] ?? null) === ['cbs' => 8.8, 'ibsEstadual' => 8.0, 'ibsMunicipal' => 2.0]);
    }

    public function test_busca_de_classificacao_e_estimativa_de_venda_pela_funcao(): void
    {
        $this->config();
        Http::fake([
            'rtc.test/api/calculadora/dados-abertos/versao' => Http::response(['versaoApp' => '1.7.3']),
            'rtc.test/api/calculadora/dados-abertos/classificacoes-tributarias/cbs-ibs*' => Http::response([
                ['codigo' => '000001', 'descricao' => 'Situações tributadas integralmente pelo IBS e CBS.', 'descricaoTratamentoTributario' => 'Tributação integral'],
                ['codigo' => '200003', 'descricao' => 'Produtos da cesta básica.', 'descricaoTratamentoTributario' => 'Alíquota zero'],
            ]),
            'rtc.test/api/calculadora/observabilidade/regime-geral' => Http::response(['objetos' => [$this->calc(1, '0.90', '0.10')]]),
        ]);
        $p = $this->product(['ncm' => '61091000', 'cclass_trib' => '000001']);
        $order = Schema::newId();
        DB::table('service_orders')->insert(['id' => $order, 'tenant_id' => $this->tenant, 'title' => 'Venda', 'order_number' => 1, 'status' => 'completed']);
        DB::table('service_order_items')->insert(['id' => Schema::newId(), 'service_order_id' => $order, 'product_id' => $p, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 100, 'total' => 100]);
        $viewer = new Viewer(Schema::newId());
        $viewer->tenantIds = [$this->tenant];
        $fn = app(FiscalRtc::class);

        $found = $fn->handle(Request::create('/', 'POST', ['action' => 'classifications', 'search' => 'cesta']), $viewer);
        $this->assertSame(['200003'], array_column($found['classifications'], 'codigo'));
        $this->assertSame('200', $found['classifications'][0]['cst']);

        $sale = $fn->handle(Request::create('/', 'POST', ['action' => 'estimate', 'order_id' => $order]), $viewer);
        $this->assertSame(1.0, $sale['estimate']['totals']['total']);

        $outsider = new Viewer(Schema::newId());
        $this->expectException(FunctionException::class);
        $fn->handle(Request::create('/', 'POST', ['action' => 'estimate', 'order_id' => $order]), $outsider);
    }
}
