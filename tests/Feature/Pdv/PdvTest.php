<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Tests\TestCase;

/** PDV pelo servidor, NFC-e (Focus NFe) e eventos para n8n/webhooks de saída. */
class PdvTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private Viewer $admin;

    private PdvService $pdv;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-27 12:00:00'); // em 2027 a calculadora passa a exigir as alíquotas nominais
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Camiseta', 'unit_price' => 15, 'stock_quantity' => 10, 'is_active' => true, 'ncm' => '6109.10.00', 'sku' => 'CAM1']);
        $this->admin = $this->person();
        $this->admin->isSuperAdmin = true;
        $this->pdv = app(PdvService::class);
    }

    private function person(): Viewer
    {
        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $v->id, 'name' => 'Op', 'email' => $v->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $v->id, 'tenant_id' => $this->tenant, 'full_name' => 'Operador']);

        return $v;
    }

    private function operator(array $perms): Viewer
    {
        $v = $this->person();
        DB::table('pdv_permissions')->insert(['id' => Schema::newId(), 'user_id' => $v->id, 'tenant_id' => $this->tenant] + $perms);

        return $v;
    }

    private function sale(array $payments, int $qty = 3, float $discount = 0, ?Viewer $v = null, array $extra = []): array
    {
        return $this->pdv->saveSale($v ?? $this->admin, array_merge([
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'discount' => $discount,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => $qty, 'unit_price' => 15]],
            'payments' => $payments,
        ], $extra));
    }

    public function test_venda_baixa_estoque_da_troco_e_fecha_caixa_so_com_dinheiro(): void
    {
        $reg = $this->pdv->openRegister($this->admin, $this->tenant, $this->store, 100);
        $sale = $this->sale([['method' => 'cash', 'amount' => 50]], extra: ['cash_register_id' => $reg['id']]);
        $this->assertSame('paid', $sale['payment_status']);
        $this->assertSame(45.0, (float) $sale['payment_details'][0]['amount']);
        $this->assertSame(5.0, (float) $sale['payment_details'][0]['change']);
        $this->assertEquals(7, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertSame(1, (int) $sale['order_number']);
        $titled = $this->sale([['method' => 'cash', 'amount' => 15]], 1, extra: ['cash_register_id' => $reg['id'], 'title' => 'Venda #901088']);
        $this->assertSame('Venda 2', $titled['title']);
        $this->pdv->cancelSale($this->admin, $titled['id'], 'Teste');

        $this->sale([['method' => 'credit_card', 'amount' => 30, 'installments' => 2]], 2, extra: ['cash_register_id' => $reg['id']]);
        $this->pdv->movement($this->admin, $reg['id'], 'withdrawal', 20, 'Troco do banco');
        $s = $this->pdv->summary($reg['id']);
        $this->assertSame(75.0, (float) $s['sales_total']);
        $this->assertSame(125.0, $s['expected_cash']); // 100 + 45 em dinheiro - 20 de sangria; cartão fica fora
        $this->assertSame(30.0, (float) $s['by_method']['credit_card']);

        $closed = $this->pdv->closeRegister($this->admin, $reg['id'], 120, null);
        $this->assertEquals(-5, DB::table('cash_registers')->where('id', $reg['id'])->value('difference'));
        $this->assertSame('closed', $closed['register']['status']);
        $this->expectException(InvalidArgumentException::class);
        $this->sale([['method' => 'cash', 'amount' => 15]], 1, extra: ['cash_register_id' => $reg['id']]);
    }

    public function test_carne_gera_parcelas_e_cancelamento_devolve_estoque(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Rita', 'phone' => '5511900001111']);
        try {
            $this->sale([['method' => 'carne', 'amount' => 45, 'installments' => 3]]);
            $this->fail('carnê sem cliente deveria falhar');
        } catch (InvalidArgumentException) {
        }
        $sale = $this->sale([['method' => 'carne', 'amount' => 45, 'installments' => 3, 'first_due' => '2026-12-10']], extra: ['contact_id' => $contact['id']]);
        $this->assertSame('pending', $sale['payment_status']);
        $this->assertCount(3, $sale['receivables']);
        $this->assertSame(['2026-12-10', '2027-01-10', '2027-02-10'], array_map(fn ($r) => substr($r['due_date'], 0, 10), $sale['receivables']));
        $this->assertEquals(45, array_sum(array_column($sale['receivables'], 'amount')));

        // editar a quantidade refaz o estoque e as parcelas
        $sale = $this->pdv->saveSale($this->admin, ['tenant_id' => $this->tenant, 'id' => $sale['id'], 'contact_id' => $contact['id'],
            'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'carne', 'amount' => 15, 'installments' => 1]]]);
        $this->assertEquals(9, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertCount(1, $sale['receivables']);

        $this->pdv->cancelSale($this->admin, $sale['id'], 'desistiu');
        $this->assertEquals(10, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertSame('cancelled', DB::table('accounts_receivable')->where('service_order_id', $sale['id'])->value('status'));
        $this->assertSame(4, DB::table('stock_movements')->where('product_id', $this->product)->count());
    }

    public function test_permissoes_do_operador(): void
    {
        $op = $this->operator(['can_create_sale' => true, 'can_give_discount' => false, 'can_change_price' => false, 'can_cancel_sale' => false]);
        $sale = $this->sale([['method' => 'pix_manual', 'amount' => 45]], v: $op);
        $this->assertSame($op->id, $sale['created_by']);
        foreach ([
            fn () => $this->sale([['method' => 'cash', 'amount' => 40]], 3, 5, $op),
            fn () => $this->pdv->saveSale($op, ['tenant_id' => $this->tenant, 'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 1]], 'payments' => [['method' => 'cash', 'amount' => 1]]]),
            fn () => $this->pdv->cancelSale($op, $sale['id'], 'x'),
            fn () => $this->sale([['method' => 'cash', 'amount' => 10]], v: $op),
        ] as $i => $call) {
            try {
                $call();
                $this->fail("chamada $i deveria ser recusada");
            } catch (InvalidArgumentException) {
            }
        }
    }

    public function test_nfce_pela_focus_nfe(): void
    {
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-23', 'nfe_provider' => 'focus_nfe', 'nfe_api_key' => 'tok123', 'ambiente' => 'homologacao', 'is_active' => true]);
        Http::fake(['homologacao.focusnfe.com.br/v2/nfce*' => fn (Request $r) => $r->method() === 'DELETE'
            ? Http::response(['status' => 'cancelado', 'status_sefaz' => '135', 'mensagem_sefaz' => 'Evento registrado'])
            : Http::response(['status' => 'autorizado', 'status_sefaz' => '100', 'mensagem_sefaz' => 'Autorizado o uso da NF-e', 'chave_nfe' => 'NFe3525', 'numero' => '7', 'serie' => '1', 'caminho_danfe' => '/arquivos/danfe.html', 'qrcode_url' => 'https://sefaz/qr'], 201)]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 30], ['method' => 'pix_manual', 'amount' => 10]], 3, 5);

        $f = app(FiscalService::class)->issue($sale['id'], '123.456.789-09');
        $this->assertSame('autorizado', $f['status']);
        $this->assertSame('https://homologacao.focusnfe.com.br/arquivos/danfe.html', $f['danfe_url']);
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return str_contains($r->url(), '/v2/nfce?ref=of-') && $r->hasHeader('Authorization', 'Basic '.base64_encode('tok123:'))
                && $b['cnpj_emitente'] === '12345678000123' && $b['cpf_destinatario'] === '12345678909'
                && $b['items'][0]['codigo_ncm'] === '61091000' && $b['items'][0]['valor_desconto'] == 5
                && $b['formas_pagamento'][0] === ['forma_pagamento' => '01', 'valor_pagamento' => 30.0]
                && $b['formas_pagamento'][1]['forma_pagamento'] === '17';
        });
        // emitir de novo não duplica
        app(FiscalService::class)->issue($sale['id']);
        Http::assertSentCount(1);

        $this->expectException(InvalidArgumentException::class);
        app(FiscalService::class)->cancel($sale['id'], 'curto');
    }

    public function test_nfce_leva_cbs_e_ibs_da_calculadora_da_receita(): void
    {
        config(['services.rtc.url' => 'http://rtc.test/api']);
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12345678000123', 'nfe_provider' => 'focus_nfe',
            'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true, 'regime_tributario' => 'lucro_presumido',
            'codigo_municipio_ibge' => '3550308', 'endereco' => json_encode(['state' => 'SP'])]);
        DB::table('products')->update(['cclass_trib' => '000001']);
        Http::fake([
            'rtc.test/api/calculadora/dados-abertos/versao' => Http::response(['versaoApp' => '1.7.3']),
            'rtc.test/api/calculadora/observabilidade/regime-geral' => Http::response(['objetos' => [['nObj' => 1, 'estadoItem' => 'CALCULADO',
                'tribCalc' => ['IBSCBS' => ['gIBSCBS' => ['gCBS' => ['pCBS' => '0.90', 'vCBS' => '0.36'], 'gIBSUF' => ['pIBSUF' => '0.10', 'vIBSUF' => '0.04'],
                    'gIBSMun' => ['pIBSMun' => '0.00', 'vIBSMun' => '0.00'], 'vIBS' => '0.04']]]]]]),
            'homologacao.focusnfe.com.br/*' => Http::response(['status' => 'autorizado', 'status_sefaz' => '100', 'chave_nfe' => 'NFe1', 'numero' => '1', 'serie' => '1'], 201),
        ]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 40]], 3, 5);

        app(FiscalService::class)->issue($sale['id']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/regime-geral') && $r->data()['itens'][0]['baseCalculo'] == 40);
        Http::assertSent(function (Request $r) {
            $b = $r->data();
            $i = $b['items'][0] ?? [];

            return str_contains($r->url(), '/v2/nfce') && $i['ibs_cbs_situacao_tributaria'] === '000' && $i['ibs_cbs_classificacao_tributaria'] === '000001'
                && $i['ibs_cbs_base_calculo'] == 40 && $i['cbs_aliquota'] == 0.9 && $i['cbs_valor'] == 0.36 && $i['ibs_uf_aliquota'] == 0.1
                && $i['ibs_uf_valor'] == 0.04 && $i['ibs_mun_valor'] == 0 && $i['ibs_valor_total'] == 0.04
                && $b['cbs_valor_total'] == 0.36 && $b['ibs_valor_total'] == 0.04 && $b['ibs_cbs_base_calculo'] == 40;
        });
    }

    public function test_nfce_com_aliquota_reduzida_leva_o_grupo_de_reducao_e_item_sem_calculo_tira_o_grupo(): void
    {
        config(['services.rtc.url' => 'http://rtc.test/api']);
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12345678000123', 'nfe_provider' => 'focus_nfe',
            'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true, 'regime_tributario' => 'lucro_real',
            'codigo_municipio_ibge' => '3550308', 'endereco' => json_encode(['state' => 'SP'])]);
        DB::table('products')->update(['cclass_trib' => '200003']);
        Http::fake([
            'rtc.test/api/calculadora/dados-abertos/versao' => Http::response(['versaoApp' => '1.7.3']),
            'rtc.test/api/calculadora/observabilidade/regime-geral' => Http::response(['objetos' => [['nObj' => 1, 'estadoItem' => 'CALCULADO',
                'tribCalc' => ['IBSCBS' => ['gIBSCBS' => [
                    'gCBS' => ['pCBS' => '0.90', 'vCBS' => '0.16', 'gRed' => ['pRedAliq' => '60.00', 'pAliqEfet' => '0.36']],
                    'gIBSUF' => ['pIBSUF' => '0.10', 'vIBSUF' => '0.02', 'gRed' => ['pRedAliq' => '60.00', 'pAliqEfet' => '0.04']],
                    'gIBSMun' => ['pIBSMun' => '0.00', 'vIBSMun' => '0.00', 'gRed' => ['pRedAliq' => '60.00', 'pAliqEfet' => '0.00']], 'vIBS' => '0.02']]]]]]),
            'homologacao.focusnfe.com.br/*' => Http::response(['status' => 'autorizado', 'status_sefaz' => '100', 'chave_nfe' => 'NFe1', 'numero' => '1', 'serie' => '1'], 201),
        ]);
        app(FiscalService::class)->issue($this->sale([['method' => 'cash', 'amount' => 45]])['id']);
        Http::assertSent(function (Request $r) {
            $i = $r->data()['items'][0] ?? [];

            return str_contains($r->url(), '/v2/nfce') && $i['ibs_cbs_situacao_tributaria'] === '200' && $i['cbs_aliquota'] == 0.9
                && $i['cbs_percentual_reducao_aliquota'] == 60 && $i['cbs_aliquota_efetiva'] == 0.36 && $i['ibs_uf_aliquota_efetiva'] == 0.04
                && $i['ibs_mun_percentual_reducao_aliquota'] == 60 && $i['cbs_valor'] == 0.16;
        });

        // Item que a calculadora não calculou: a nota sai sem o grupo (nada pela metade)
        DB::table('products')->update(['cclass_trib' => null]);
        Http::fake(['homologacao.focusnfe.com.br/*' => Http::response(['status' => 'autorizado', 'status_sefaz' => '100', 'chave_nfe' => 'NFe2', 'numero' => '2', 'serie' => '1'], 201)]);
        app(FiscalService::class)->issue($this->sale([['method' => 'cash', 'amount' => 45]])['id']);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/v2/nfce') && ($r->data()['items'][0]['valor_bruto'] ?? 0) == 45 && ! isset($r->data()['cbs_valor_total']) && ! isset($r->data()['items'][0]['cbs_valor']));
    }

    public function test_nfce_do_simples_nao_leva_cbs_e_ibs(): void
    {
        config(['services.rtc.url' => 'http://rtc.test/api']);
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12345678000123', 'nfe_provider' => 'focus_nfe',
            'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true, 'regime_tributario' => 'simples_nacional']);
        Http::fake(['homologacao.focusnfe.com.br/*' => Http::response(['status' => 'autorizado', 'status_sefaz' => '100', 'chave_nfe' => 'NFe1', 'numero' => '1', 'serie' => '1'], 201)]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);

        app(FiscalService::class)->issue($sale['id']);
        Http::assertNotSent(fn (Request $r) => str_contains($r->url(), 'rtc.test'));
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/v2/nfce') && ! isset($r->data()['cbs_valor_total']) && ! isset($r->data()['items'][0]['cbs_valor']));
    }

    public function test_nfce_sem_comunicacao_fica_pendente_e_o_retry_autoriza(): void
    {
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12345678000123', 'nfe_provider' => 'focus_nfe', 'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);

        $sefazNoAr = false;
        Http::fake(['homologacao.focusnfe.com.br/*' => function () use (&$sefazNoAr) {
            if (! $sefazNoAr) {
                throw new ConnectionException('timeout');
            }

            return Http::response(['status' => 'autorizado', 'status_sefaz' => '100', 'chave_nfe' => 'NFe1', 'numero' => '1', 'serie' => '1'], 201);
        }]);

        // SEFAZ fora do ar: a venda não trava e a nota fica pendente
        $f = app(FiscalService::class)->issue($sale['id']);
        $this->assertSame('pendente_comunicacao', $f['status']);
        $this->assertSame(1, $f['tentativas']);
        $this->assertSame('completed', DB::table('service_orders')->where('id', $sale['id'])->value('status'));

        // Ainda fora do ar: o reenvio conta a nota como pendente, sem autorizar
        $this->assertSame(['tentadas' => 1, 'autorizadas' => 0, 'pendentes' => 1, 'erros' => 0], app(FiscalService::class)->retryPending());

        // Voltou: o reenvio automático autoriza
        $sefazNoAr = true;
        $r = app(FiscalService::class)->retryPending();
        $this->assertSame(1, $r['tentadas']);
        $this->assertSame(1, $r['autorizadas']);
        $fiscal = json_decode((string) DB::table('service_orders')->where('id', $sale['id'])->value('fiscal_data'), true);
        $this->assertSame('autorizado', $fiscal['status']);

        // Nota já autorizada não é tentada de novo
        $this->assertSame(0, app(FiscalService::class)->retryPending()['tentadas']);
    }

    public function test_nfce_exige_ncm_e_configuracao(): void
    {
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);
        try {
            app(FiscalService::class)->issue($sale['id']);
            $this->fail('sem configuração deveria falhar');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('Configurações', $e->getMessage());
        }
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12345678000123', 'nfe_provider' => 'focus_nfe', 'nfe_api_key' => 't', 'is_active' => true]);
        DB::table('products')->update(['ncm' => null]);
        $this->expectExceptionMessage('NCM');
        app(FiscalService::class)->issue($sale['id']);
    }

    /** Config da Webmania com as quatro credenciais e a classe de imposto. */
    private function webmania(): void
    {
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-23',
            'nfe_provider' => 'webmania', 'ambiente' => 'homologacao', 'is_active' => true,
            'webmania_consumer_key' => 'ck', 'webmania_consumer_secret' => 'cs', 'webmania_access_token' => 'at',
            'webmania_access_token_secret' => 'ats', 'webmania_classe_imposto' => 'CLASSE1']);
    }

    public function test_nfce_pela_webmania(): void
    {
        $this->webmania();
        Http::fake(['webmania.com.br/api/1/nfe/emissao/' => Http::response([
            'uuid' => 'uuid-1', 'status' => 'aprovado', 'chave' => '3525000000000000000000000000000000000001',
            'nfe' => 12, 'serie' => 1, 'danfe' => 'https://webmania.com.br/danfe/uuid-1.pdf', 'xml' => 'https://webmania.com.br/xml/uuid-1.xml',
        ])]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 30], ['method' => 'pix_manual', 'amount' => 10]], 3, 5);

        $f = app(FiscalService::class)->issue($sale['id'], '123.456.789-09');
        $this->assertSame('autorizado', $f['status']);
        $this->assertSame('webmania', $f['provider']);
        $this->assertSame('uuid-1', $f['uuid']);
        $this->assertSame('12', $f['numero']);
        $this->assertSame('https://webmania.com.br/danfe/uuid-1.pdf', $f['danfe_url']);
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return $r->hasHeader('X-Consumer-Key', 'ck') && $r->hasHeader('X-Access-Token-Secret', 'ats')
                && $b['modelo'] === 'nfce' && $b['ambiente'] === 2
                && $b['produtos'][0]['ncm'] === '61091000' && $b['produtos'][0]['classe_imposto'] === 'CLASSE1'
                && $b['pedido']['forma_pagamento'] === ['01', '17']
                && $b['pedido']['valor_pagamento'] === ['30.00', '10.00']
                && ! isset($b['pedido']['bandeira']) // nenhum pagamento em cartão: o bloco não vai
                && $b['cliente']['cpf'] === '12345678909'
                && str_contains((string) $b['url_notificacao'], '/api/webhooks/fiscal/'.$this->tenant.'/');
        });

        // nota autorizada não é reenviada
        app(FiscalService::class)->issue($sale['id']);
        Http::assertSentCount(1);
    }

    public function test_contingencia_offline_da_webmania_entrega_o_danfe_e_nao_reemite(): void
    {
        $this->webmania();
        $sefazNoAr = false;
        Http::fake([
            'webmania.com.br/api/1/nfe/emissao/' => Http::response([
                'uuid' => 'uuid-2', 'status' => 'contingencia', 'chave' => '3525000000000000000000000000000000000002',
                'nfe' => 13, 'serie' => 1, 'danfe' => 'https://webmania.com.br/danfe/uuid-2.pdf',
            ]),
            'webmania.com.br/api/1/nfe/consulta/*' => function () use (&$sefazNoAr) {
                return Http::response([['uuid' => 'uuid-2', 'status' => $sefazNoAr ? 'aprovado' : 'contingencia',
                    'chave' => '3525000000000000000000000000000000000002', 'nfe' => 13, 'serie' => 1,
                    'danfe' => 'https://webmania.com.br/danfe/uuid-2.pdf']]);
            },
        ]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);

        // SEFAZ fora do ar: a Webmania emite offline e já devolve o DANFE para entregar ao cliente
        $f = app(FiscalService::class)->issue($sale['id']);
        $this->assertSame('contingencia', $f['status']);
        $this->assertTrue($f['contingencia']);
        $this->assertSame('https://webmania.com.br/danfe/uuid-2.pdf', $f['danfe_url']);
        $this->assertStringContainsString('DANFE', (string) $f['mensagem']);

        // emitir de novo na contingência consultaria, nunca reemitiria: a nota sairia duplicada
        app(FiscalService::class)->issue($sale['id']);
        Http::assertSentCount(2);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/1/nfe/consulta/'));

        // o reenvio automático também só consulta, e autoriza quando a SEFAZ volta
        $this->assertSame(['tentadas' => 1, 'autorizadas' => 0, 'pendentes' => 1, 'erros' => 0], app(FiscalService::class)->retryPending());
        $sefazNoAr = true;
        $this->assertSame(1, app(FiscalService::class)->retryPending()['autorizadas']);
        $fiscal = json_decode((string) DB::table('service_orders')->where('id', $sale['id'])->value('fiscal_data'), true);
        $this->assertSame('autorizado', $fiscal['status']);
        $this->assertFalse($fiscal['contingencia']);
    }

    public function test_webmania_recusada_vira_erro_mesmo_com_http_200(): void
    {
        $this->webmania();
        // A Webmania devolve 200 com "error" em parte das validações.
        Http::fake(['webmania.com.br/*' => Http::response(['error' => 'Classe de imposto não encontrada'])]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);

        $f = app(FiscalService::class)->issue($sale['id']);
        $this->assertSame('erro', $f['status']);
        $this->assertSame('Classe de imposto não encontrada', $f['mensagem']);
    }

    public function test_aviso_do_provedor_consulta_a_nota_de_novo_antes_de_gravar(): void
    {
        $this->webmania();
        Http::fake([
            'webmania.com.br/api/1/nfe/emissao/' => Http::response(['uuid' => 'uuid-3', 'status' => 'processamento']),
            'webmania.com.br/api/1/nfe/consulta/*' => Http::response([['uuid' => 'uuid-3', 'status' => 'aprovado',
                'chave' => '3525000000000000000000000000000000000003', 'nfe' => 14, 'serie' => 1]]),
        ]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);
        $this->assertSame('processando_autorizacao', app(FiscalService::class)->issue($sale['id'])['status']);

        // segredo errado não move nada
        try {
            app(FiscalService::class)->webhook($this->tenant, str_repeat('0', 32), ['uuid' => 'uuid-3']);
            $this->fail('aviso com segredo errado deveria falhar');
        } catch (InvalidArgumentException) {
        }

        $r = app(FiscalService::class)->webhook($this->tenant, FiscalService::webhookSecret($this->tenant), ['uuid' => 'uuid-3']);
        $this->assertSame(['ok' => true, 'status' => 'autorizado'], $r);
        $fiscal = json_decode((string) DB::table('service_orders')->where('id', $sale['id'])->value('fiscal_data'), true);
        $this->assertSame('autorizado', $fiscal['status']);
        $this->assertSame('3525000000000000000000000000000000000003', $fiscal['chave']);

        // aviso de nota que não é desta empresa não derruba nada
        $this->assertFalse(app(FiscalService::class)->webhook($this->tenant, FiscalService::webhookSecret($this->tenant), ['uuid' => 'uuid-X'])['ok']);
    }

    /** Destinatário completo que a NF-e e a NFS-e de empresa exigem. */
    private function destinatario(array $extra = []): array
    {
        return array_merge(['nome' => 'Mercado Central ME', 'logradouro' => 'Rua das Flores', 'numero' => '100',
            'bairro' => 'Centro', 'municipio' => 'Cidade', 'uf' => 'sp', 'cep' => '01001-000'], $extra);
    }

    public function test_nfe_modelo_55_exige_destinatario_completo_e_guarda_o_endereco(): void
    {
        $this->webmania();
        Http::fake(['webmania.com.br/api/1/nfe/emissao/' => Http::response([
            'uuid' => 'uuid-55', 'status' => 'aprovado', 'chave' => '3525000000000000000000000000000000000055',
            'nfe' => 20, 'serie' => 1, 'danfe' => 'https://webmania.com.br/danfe/uuid-55.pdf',
        ])]);
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Mercado', 'phone' => '5511933334444']);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]], extra: ['contact_id' => $contact['id']]);

        // sem endereço a NF-e não sai, e a mensagem diz o que falta
        try {
            app(FiscalService::class)->issue($sale['id'], '12.345.678/0001-23', 'nfe');
            $this->fail('NF-e sem destinatário deveria falhar');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('endereço', $e->getMessage());
            $this->assertStringContainsString('CEP', $e->getMessage());
        }
        Http::assertNothingSent();

        $f = app(FiscalService::class)->issue($sale['id'], '12.345.678/0001-23', 'nfe', $this->destinatario(['ie' => '1234567']));
        $this->assertSame('autorizado', $f['status']);
        $this->assertSame('nfe', $f['modelo']);
        $this->assertSame('nfe', DB::table('service_orders')->where('id', $sale['id'])->value('receipt_type'));
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return $b['modelo'] === 'nfe' && $b['operacao'] === 1 && $b['natureza_operacao'] === 'VENDA DE MERCADORIA'
                && $b['pedido']['presenca'] === 1 && $b['pedido']['modalidade_frete'] === 9
                && $b['cliente'] === ['cnpj' => '12345678000123', 'razao_social' => 'Mercado Central ME', 'ie' => '1234567',
                    'endereco' => 'Rua das Flores', 'numero' => '100', 'bairro' => 'Centro', 'cidade' => 'Cidade',
                    'uf' => 'SP', 'cep' => '01001000'];
        });

        // o endereço fica no contato, para a próxima nota não ser digitada de novo
        $meta = json_decode((string) DB::table('contacts')->where('id', $contact['id'])->value('metadata'), true);
        $this->assertSame('Rua das Flores', $meta['endereco']['logradouro']);
        $this->assertSame('01001-000', $meta['endereco']['cep']);
    }

    public function test_nfce_continua_sem_exigir_destinatario_e_manda_os_campos_da_sefaz(): void
    {
        $this->webmania();
        Http::fake(['webmania.com.br/*' => Http::response(['uuid' => 'u', 'status' => 'aprovado', 'nfe' => 1, 'serie' => 1])]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);

        $this->assertSame('autorizado', app(FiscalService::class)->issue($sale['id'])['status']);
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return $b['modelo'] === 'nfce' && $b['operacao'] === 1 && $b['natureza_operacao'] === 'VENDA AO CONSUMIDOR'
                && $b['pedido']['presenca'] === 1 && $b['pedido']['modalidade_frete'] === 9 && ! isset($b['cliente']);
        });
    }

    public function test_nfse_sai_pela_api_2_da_webmania_com_token_proprio(): void
    {
        $this->webmania();
        $sale = $this->sale([['method' => 'pix_manual', 'amount' => 45]]);

        // sem o token da API 2.0 a NFS-e não sai, e a tela diz o porquê
        try {
            app(FiscalService::class)->issue($sale['id'], null, 'nfse');
            $this->fail('NFS-e sem token deveria falhar');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('API 2.0', $e->getMessage());
        }

        DB::table('fiscal_config')->where('tenant_id', $this->tenant)->update(['webmania_nfse_token' => 'tok-nfse', 'webmania_nfse_classe_imposto' => 'SERV1']);
        Http::fake([
            'api.webmania.com.br/2/nfse/emissao' => Http::response(['uuid' => 'uuid-s1', 'status' => 'agendado']),
            'api.webmania.com.br/2/nfse/consulta/*' => Http::response(['uuid' => 'uuid-s1', 'status' => 'aprovado',
                'numero' => '7', 'codigo_verificacao' => 'ABC123', 'pdf_nfse' => 'https://api.webmania.com.br/nfse/uuid-s1',
                'xml' => 'https://api.webmania.com.br/xmlnfse/uuid-s1']),
            'api.webmania.com.br/2/nfse/cancelar' => Http::response(['uuid' => 'uuid-s1', 'status' => 'cancelado']),
        ]);

        $f = app(FiscalService::class)->issue($sale['id'], null, 'nfse');
        $this->assertSame('processando_autorizacao', $f['status']);
        $this->assertSame('nfse', $f['modelo']);
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return str_contains($r->url(), 'api.webmania.com.br/2/nfse/emissao')
                && $r->hasHeader('Authorization', 'Bearer tok-nfse')
                && $b['ambiente'] === 2
                && $b['rps'][0]['servico']['valor_servicos'] === '45.00'
                && $b['rps'][0]['servico']['classe_imposto'] === 'SERV1'
                && str_contains($b['rps'][0]['servico']['discriminacao'], 'Camiseta')
                && ! isset($b['rps'][0]['tomador']);
        });

        // em processamento, nova emissão só consulta
        $f = app(FiscalService::class)->issue($sale['id'], null, 'nfse');
        $this->assertSame('autorizado', $f['status']);
        $this->assertSame('7', $f['numero']);
        $this->assertSame('ABC123', $f['codigo_verificacao']);
        $this->assertSame('https://api.webmania.com.br/nfse/uuid-s1', $f['danfe_url']);

        $c = app(FiscalService::class)->cancel($sale['id'], 'Servico nao prestado ao cliente');
        $this->assertSame('cancelado', $c['status']);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/2/nfse/cancelar')
            && $r->data() === ['uuid' => 'uuid-s1', 'motivo' => 1, 'justificativa' => 'Servico nao prestado ao cliente']);
    }

    public function test_nfse_para_empresa_exige_o_tomador_completo(): void
    {
        $this->webmania();
        DB::table('fiscal_config')->where('tenant_id', $this->tenant)->update(['webmania_nfse_token' => 'tok-nfse']);
        Http::fake(['api.webmania.com.br/*' => Http::response(['uuid' => 'u', 'status' => 'agendado'])]);
        $sale = $this->sale([['method' => 'pix_manual', 'amount' => 45]]);

        try {
            app(FiscalService::class)->issue($sale['id'], '12.345.678/0001-23', 'nfse');
            $this->fail('NFS-e de empresa sem endereço deveria falhar');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('tomador', $e->getMessage());
        }

        $f = app(FiscalService::class)->issue($sale['id'], '12.345.678/0001-23', 'nfse', $this->destinatario());
        $this->assertSame('processando_autorizacao', $f['status']);
        Http::assertSent(fn (Request $r) => ($r->data()['rps'][0]['tomador']['cnpj'] ?? null) === '12345678000123'
            && ($r->data()['rps'][0]['tomador']['cidade'] ?? null) === 'Cidade');

        // pessoa física precisa só de CPF e nome
        $outra = $this->sale([['method' => 'pix_manual', 'amount' => 45]]);
        app(FiscalService::class)->issue($outra['id'], '123.456.789-09', 'nfse', ['nome' => 'Ana']);
        Http::assertSent(fn (Request $r) => ($r->data()['rps'][0]['tomador'] ?? null) === ['cpf' => '12345678909', 'nome_completo' => 'Ana']);
    }

    public function test_nfe_pela_focus_nfe_usa_o_caminho_e_os_campos_do_modelo_55(): void
    {
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-23',
            'nfe_provider' => 'focus_nfe', 'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true]);
        Http::fake(['homologacao.focusnfe.com.br/v2/nfe*' => Http::response(['status' => 'autorizado', 'chave_nfe' => 'NFe55', 'numero' => '9', 'serie' => '1'], 201)]);
        $sale = $this->sale([['method' => 'cash', 'amount' => 45]]);

        $f = app(FiscalService::class)->issue($sale['id'], '12.345.678/0001-23', 'nfe', $this->destinatario());
        $this->assertSame('autorizado', $f['status']);
        $this->assertSame('nfe', $f['modelo']);
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return str_contains($r->url(), '/v2/nfe?ref=ofnfe-')
                && $b['tipo_documento'] === '1' && $b['finalidade_emissao'] === '1'
                && $b['natureza_operacao'] === 'VENDA DE MERCADORIA'
                && $b['cnpj_destinatario'] === '12345678000123' && $b['nome_destinatario'] === 'Mercado Central ME'
                && $b['logradouro_destinatario'] === 'Rua das Flores' && $b['uf_destinatario'] === 'SP'
                && $b['cep_destinatario'] === '01001000' && $b['indicador_inscricao_estadual_destinatario'] === '9';
        });

        // a Focus NFe não emite NFS-e neste sistema: a tela diz, em vez de tentar
        $outra = $this->sale([['method' => 'cash', 'amount' => 45]]);
        $this->expectExceptionMessage('não emite NFSE');
        app(FiscalService::class)->issue($outra['id'], null, 'nfse');
    }

    public function test_a_tela_lista_os_provedores_e_quem_tem_contingencia_offline(): void
    {
        $p = collect(app(FiscalService::class)->providers())->keyBy('provider');
        $this->assertSame(['focus_nfe', 'webmania', 'sefaz_direto'], $p->keys()->all());
        $this->assertTrue($p['sefaz_direto']['offline_contingency']);
        $this->assertFalse($p['focus_nfe']['offline_contingency']);
        $this->assertTrue($p['webmania']['offline_contingency']);
        $this->assertSame(['nfce', 'nfe', 'nfse'], $p['webmania']['models']);
        $this->assertSame(['nfce', 'nfe'], $p['focus_nfe']['models']);
        $this->assertNotEmpty($p['webmania']['fields']);
    }

    public function test_eventos_vao_para_n8n_e_webhooks_de_saida(): void
    {
        Http::fake(['*' => Http::response(['ok' => true])]);
        DB::table('n8n_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'webhook_url' => 'https://n8n.exemplo.com/webhook/x', 'api_key' => 'k', 'is_active' => true, 'triggers' => json_encode(['new_ticket' => true, 'new_contact' => false])]);
        $hook = Schema::newId();
        DB::table('webhook_configs')->insert(['id' => $hook, 'tenant_id' => $this->tenant, 'webhook_url' => 'https://erp.exemplo.com/hook', 'webhook_token' => 'segredo', 'is_active' => true, 'events' => json_encode(['contact.created', 'sale.completed'])]);

        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Rui', 'phone' => '5511911112222']);
        Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'status' => 'open', 'priority' => 'medium', 'channel' => 'webchat']);
        $this->sale([['method' => 'cash', 'amount' => 45]]);

        Http::assertSent(fn (Request $r) => $r->url() === 'https://n8n.exemplo.com/webhook/x' && $r['event'] === 'ticket.created');
        Http::assertNotSent(fn (Request $r) => $r->url() === 'https://n8n.exemplo.com/webhook/x' && $r['event'] === 'contact.created');
        Http::assertSent(fn (Request $r) => $r->url() === 'https://erp.exemplo.com/hook' && $r['event'] === 'contact.created'
            && $r->header('X-OmniFlow-Signature')[0] === 'sha256='.hash_hmac('sha256', $r->body(), 'segredo'));
        Http::assertSent(fn (Request $r) => $r->url() === 'https://erp.exemplo.com/hook' && $r['event'] === 'sale.completed');
        Http::assertNotSent(fn (Request $r) => $r->url() === 'https://erp.exemplo.com/hook' && $r['event'] === 'ticket.created');
        $this->assertSame(200, (int) DB::table('webhook_configs')->where('id', $hook)->value('last_status'));
    }

    public function test_ordem_de_servico_aberta_sem_pagamento_e_paga_depois(): void
    {
        $reg = $this->pdv->openRegister($this->admin, $this->tenant, $this->store, 0);
        $os = $this->pdv->saveSale($this->admin, ['tenant_id' => $this->tenant, 'store_id' => $this->store, 'cash_register_id' => $reg['id'],
            'status' => 'open', 'title' => 'Troca de tela', 'equipment' => 'Celular X', 'assigned_to' => $this->admin->id,
            'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 15]]]);
        $this->assertSame('pending', $os['payment_status']);
        $this->assertSame($this->admin->id, $os['assigned_to']);
        try {
            $this->pdv->saveSale($this->admin, ['tenant_id' => $this->tenant, 'id' => $os['id'], 'status' => 'delivered',
                'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 15]]]);
            $this->fail('entregar sem pagamento deveria falhar');
        } catch (InvalidArgumentException) {
        }
        $this->pdv->closeRegister($this->admin, $reg['id'], 0, null);
        $reg2 = $this->pdv->openRegister($this->admin, $this->tenant, $this->store, 0);
        $done = $this->pdv->saveSale($this->admin, ['tenant_id' => $this->tenant, 'id' => $os['id'], 'status' => 'delivered', 'cash_register_id' => $reg2['id'],
            'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 15]], 'payments' => [['method' => 'cash', 'amount' => 15]]]);
        $this->assertSame('paid', $done['payment_status']);
        $this->assertSame($reg2['id'], $done['cash_register_id']); // pago no caixa de hoje
        $meta = json_decode((string) $done['metadata'], true);
        $this->assertSame(['open', 'delivered'], array_column($meta['status_history'], 'status'));
        $this->assertSame(15.0, $this->pdv->summary($reg2['id'])['expected_cash']);
        $this->assertEquals(9, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
    }

    public function test_estoque_por_loja_e_transferencia(): void
    {
        $filial = $this->pdv->saveStore($this->tenant, ['name' => 'Filial'])['id'];
        $this->pdv->adjustStock($this->admin, $this->product, 'entry', 5, 'compra', $this->store);
        $this->assertEquals(15, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->pdv->transferStock($this->admin, $this->product, $this->store, $filial, 2);
        $inv = fn ($store) => (float) DB::table('store_inventory')->where('store_id', $store)->where('product_id', $this->product)->value('quantity');
        $this->assertSame(3.0, $inv($this->store));
        $this->assertSame(2.0, $inv($filial));
        $this->assertEquals(15, DB::table('products')->where('id', $this->product)->value('stock_quantity'));

        $this->sale([['method' => 'cash', 'amount' => 15]], 1, extra: ['store_id' => $filial]);
        $this->assertSame(1.0, $inv($filial));
        try {
            $this->pdv->transferStock($this->admin, $this->product, $filial, $this->store, 5);
            $this->fail('transferência maior que o saldo deveria falhar');
        } catch (InvalidArgumentException) {
        }
        try {
            $this->pdv->deleteStore($this->tenant, $filial);
            $this->fail('loja com estoque não pode ser excluída');
        } catch (InvalidArgumentException) {
        }
        $today = $this->pdv->storesToday($this->tenant);
        $this->assertCount(2, $today);
    }

    public function test_desconto_por_item_entra_no_total_e_na_nfce(): void
    {
        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'discount' => 2,
            'items' => [['product_id' => $this->product, 'quantity' => 2, 'unit_price' => 15, 'discount' => 3]],
            'payments' => [['method' => 'pix_manual', 'amount' => 25]],
        ]);
        $this->assertSame(25.0, (float) $sale['total_value']); // 30 - 3 do item - 2 da venda
        $this->assertSame(3.0, (float) $sale['items'][0]['discount']);
        $this->assertSame(27.0, (float) $sale['items'][0]['total']);

        $order = DB::table('service_orders')->find($sale['id']);
        $c = (object) ['ambiente' => 'homologacao', 'cnpj' => '12345678000190', 'inscricao_estadual' => '1', 'razao_social' => 'X', 'nome_fantasia' => 'X', 'endereco' => '{}', 'csc_id' => '1', 'csc_token' => 'x', 'serie_nfce' => 1, 'numero_nfce' => 1];
        $payload = app(FiscalService::class)->payload($order, $c, null);
        $this->assertSame(5.0, (float) $payload['items'][0]['valor_desconto']);

        $semDesconto = $this->operator(['can_create_sale' => true, 'can_give_discount' => false, 'can_change_price' => true, 'can_change_payment' => true, 'can_cancel_sale' => false, 'can_view_reports' => false]);
        $this->expectException(InvalidArgumentException::class);
        $this->pdv->saveSale($semDesconto, ['tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 15, 'discount' => 1]],
            'payments' => [['method' => 'cash', 'amount' => 14]]]);
    }

    public function test_devolucao_parcial_gera_credito_e_troca_usa_o_credito(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511900002222']);
        $reg = $this->pdv->openRegister($this->admin, $this->tenant, $this->store, 50);
        $sale = $this->sale([['method' => 'credit_card', 'amount' => 40]], 3, 5, extra: ['contact_id' => $contact['id'], 'cash_register_id' => $reg['id']]);
        $this->assertEquals(7, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $itemId = $sale['items'][0]['id'];

        // devolve 1 de 3: valor proporcional ao desconto da venda (40/45 de 15)
        $r = $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $itemId, 'quantity' => 1]], 'store_credit', 'Tamanho errado', $reg['id']);
        $this->assertSame(13.33, (float) $r['return']['total']);
        $this->assertSame(13.33, $r['credit_balance']);
        $this->assertEquals(8, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertSame(13.33, $r['sale']['returned_total']);
        $this->assertFalse($r['needs_return_invoice']);

        try {
            $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $itemId, 'quantity' => 3]], 'store_credit', null, null);
            $this->fail('não pode devolver mais do que sobrou');
        } catch (InvalidArgumentException) {
        }
        try {
            $this->pdv->cancelSale($this->admin, $sale['id'], 'x');
            $this->fail('venda com devolução não pode ser cancelada');
        } catch (InvalidArgumentException) {
        }

        // troca: nova venda paga com o crédito + dinheiro
        $nova = $this->sale([['method' => 'store_credit', 'amount' => 13.33], ['method' => 'cash', 'amount' => 1.67]], 1, extra: ['contact_id' => $contact['id'], 'cash_register_id' => $reg['id']]);
        $this->assertSame('paid', $nova['payment_status']);
        $this->assertSame(0.0, $this->pdv->creditBalance($this->tenant, $contact['id']));
        try {
            $this->sale([['method' => 'store_credit', 'amount' => 15]], 1, extra: ['contact_id' => $contact['id']]);
            $this->fail('sem saldo de crédito');
        } catch (InvalidArgumentException) {
        }
        // cancelar a venda que usou o crédito devolve o crédito
        $this->pdv->cancelSale($this->admin, $nova['id'], 'desistiu');
        $this->assertSame(13.33, $this->pdv->creditBalance($this->tenant, $contact['id']));

        // devolução em dinheiro sai da gaveta
        $r2 = $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $itemId, 'quantity' => 1]], 'cash', null, $reg['id']);
        $s = $this->pdv->summary($reg['id']);
        $this->assertSame(13.33, $s['refunds_cash']);
        $this->assertSame(2, $s['returns_count']);
        $this->assertSame(round(50 - 13.33, 2), $s['expected_cash']);
        $this->assertSame($sale['id'], $this->pdv->lastSale($reg['id'])['id']); // a venda cancelada não conta
        $this->assertCount(2, $r2['sale']['returns']);
    }

    public function test_devolucao_soma_linhas_repetidas_do_mesmo_item(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Bia', 'phone' => '5511900003333']);
        $sale = $this->sale([['method' => 'credit_card', 'amount' => 30]], 2, extra: ['contact_id' => $contact['id']]);
        $itemId = $sale['items'][0]['id'];
        try {
            $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $itemId, 'quantity' => 2], ['item_id' => $itemId, 'quantity' => 2]], 'store_credit', null, null);
            $this->fail('linhas repetidas não podem passar do vendido');
        } catch (InvalidArgumentException) {
        }
        $this->assertSame(0, DB::table('sale_returns')->where('service_order_id', $sale['id'])->count());

        $r = $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $itemId, 'quantity' => 1], ['item_id' => $itemId, 'quantity' => 1]], 'store_credit', null, null);
        $this->assertCount(1, $r['return']['items']);
        $this->assertEquals(2, $r['return']['items'][0]['quantity']);
        $this->assertSame(30.0, (float) $r['return']['total']);
    }

    public function test_fechamento_por_forma_de_pagamento_e_reabertura(): void
    {
        $reg = $this->pdv->openRegister($this->admin, $this->tenant, $this->store, 20);
        $this->sale([['method' => 'cash', 'amount' => 30]], 2, extra: ['cash_register_id' => $reg['id']]);
        $this->sale([['method' => 'debit_card', 'amount' => 15]], 1, extra: ['cash_register_id' => $reg['id']]);
        $s = $this->pdv->closeRegister($this->admin, $reg['id'], 0, null, ['cash' => 48, 'debit_card' => 15, 'nada' => 1]);
        $this->assertEquals(['cash' => 48, 'debit_card' => 15], $s['counted_by_method']);
        $this->assertEquals(-2, DB::table('cash_registers')->where('id', $reg['id'])->value('difference'));

        $op = $this->operator(['can_create_sale' => true, 'can_give_discount' => true, 'can_change_price' => true, 'can_change_payment' => true, 'can_cancel_sale' => true, 'can_view_reports' => true]);
        try {
            $this->pdv->reopenRegister($op, $reg['id']);
            $this->fail('operador não reabre caixa');
        } catch (InvalidArgumentException) {
        }
        $this->assertSame('open', $this->pdv->reopenRegister($this->admin, $reg['id'])['register']['status']);
    }
}
