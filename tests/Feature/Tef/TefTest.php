<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tef;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\PdvService;
use App\Services\Tef\TefException;
use App\Services\Tef\TefManager;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** TEF do PDV com a maquininha simulada: venda, idempotência, desfazimento, cancelamento e estorno. */
class TefTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $product;

    private Viewer $admin;

    private TefManager $tef;

    private PdvService $pdv;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Matriz', 'is_active' => true]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Camiseta', 'unit_price' => 15, 'stock_quantity' => 50, 'is_active' => true, 'sku' => 'CAM1']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Admin', 'email' => $this->admin->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Admin']);
        $this->tef = app(TefManager::class);
        $this->pdv = app(PdvService::class);
    }

    private function terminal(array $settings = [], array $extra = []): array
    {
        return $this->tef->saveTerminal($this->admin, $this->tenant, array_merge([
            'name' => 'Caixa 1', 'provider' => 'simulado', 'store_id' => $this->store, 'settings' => $settings,
        ], $extra));
    }

    public function test_venda_na_maquininha_simulada_fecha_a_venda_com_nsu(): void
    {
        $terminal = $this->terminal();
        $this->assertTrue($terminal['simulated']);

        $tx = $this->tef->start($this->admin, $this->tenant, [
            'terminal_id' => $terminal['id'], 'amount' => 45, 'method' => 'credit', 'installments' => 3,
        ]);
        $this->assertSame('approved', $tx['status']);
        $this->assertStringStartsWith('SIM', (string) $tx['nsu']);
        $this->assertNotEmpty($tx['authorization_code']);
        $this->assertStringContainsString('SIMULADO', (string) $tx['receipt_customer']);

        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 3, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 45, 'installments' => 3, 'tef_transaction_id' => $tx['id']]],
        ]);
        $this->assertSame('paid', $sale['payment_status']);
        $payment = $sale['payment_details'][0];
        $this->assertSame($tx['id'], $payment['tef_transaction_id']);
        $this->assertSame($tx['nsu'], $payment['tef_nsu']);
        $this->assertTrue($payment['tef_simulated']);
        $this->assertSame($sale['id'], DB::table('tef_transactions')->where('id', $tx['id'])->value('service_order_id'));
    }

    public function test_a_mesma_chave_de_idempotencia_nao_cobra_duas_vezes(): void
    {
        $terminal = $this->terminal();
        $a = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 10, 'method' => 'debit', 'idempotency_key' => 'abc-123']);
        $b = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 10, 'method' => 'debit', 'idempotency_key' => 'abc-123']);
        $this->assertSame($a['id'], $b['id']);
        $this->assertSame(1, DB::table('tef_transactions')->where('tenant_id', $this->tenant)->count());
    }

    public function test_cartao_sem_maquininha_e_barrado_quando_a_loja_tem_terminal_ativo(): void
    {
        $this->terminal();
        $operator = new Viewer;
        $operator->id = Schema::newId();
        $operator->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $operator->id, 'name' => 'Op', 'email' => $operator->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $operator->id, 'tenant_id' => $this->tenant, 'full_name' => 'Operador']);
        DB::table('pdv_permissions')->insert([
            'id' => Schema::newId(), 'user_id' => $operator->id, 'tenant_id' => $this->tenant,
            'can_create_sale' => true, 'can_change_payment' => true, 'can_change_price' => true,
            'can_give_discount' => true, 'can_cancel_sale' => true, 'can_view_reports' => true,
            'can_card_without_tef' => false,
        ]);

        $this->expectExceptionMessage('maquininha');
        $this->pdv->saveSale($operator, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'debit_card', 'amount' => 15]],
        ]);
    }

    public function test_quem_tem_a_permissao_lanca_cartao_na_mao(): void
    {
        $this->terminal();
        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'debit_card', 'amount' => 15]],
        ]);
        $this->assertSame('paid', $sale['payment_status']);
    }

    public function test_valor_diferente_do_que_passou_na_maquininha_e_recusado(): void
    {
        $terminal = $this->terminal();
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 45, 'method' => 'credit']);
        $this->expectExceptionMessage('não é o mesmo que passou na maquininha');
        $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 2, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 30, 'tef_transaction_id' => $tx['id']]],
        ]);
    }

    public function test_transacao_recusada_nao_fecha_venda(): void
    {
        $terminal = $this->terminal(['resultado' => 'recusar']);
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 15, 'method' => 'credit']);
        $this->assertSame('declined', $tx['status']);
        $this->expectExceptionMessage('não foi aprovada');
        $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 15, 'tef_transaction_id' => $tx['id']]],
        ]);
    }

    public function test_a_mesma_transacao_nao_entra_em_duas_vendas(): void
    {
        $terminal = $this->terminal();
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 15, 'method' => 'credit']);
        $payload = [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 15, 'tef_transaction_id' => $tx['id']]],
        ];
        $this->pdv->saveSale($this->admin, $payload);
        $this->expectExceptionMessage('já está em outra venda');
        $this->pdv->saveSale($this->admin, $payload);
    }

    public function test_demora_deixa_pendente_e_o_sweep_desfaz(): void
    {
        $terminal = $this->terminal(['demora_segundos' => 120]);
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 20, 'method' => 'credit']);
        $this->assertSame('pending', $tx['status']);
        $this->assertSame('pending', $this->tef->status($this->tenant, $tx['id'])['status']);
        $this->assertCount(1, $this->tef->pending($this->tenant));

        // Pendente há muito tempo: o sweep consulta e, como segue pendente, desfaz.
        DB::table('tef_transactions')->where('id', $tx['id'])->update([
            'created_at' => now()->subHour(), 'started_at' => now()->subHour(),
            'provider_payload' => json_encode(['simulado' => true, 'demora_segundos' => 999999, 'resultado' => 'aprovar']),
        ]);
        $this->assertSame(1, $this->tef->sweep(10));
        $this->assertSame('undone', DB::table('tef_transactions')->where('id', $tx['id'])->value('status'));
        $this->assertCount(0, $this->tef->pending($this->tenant));
    }

    public function test_tempo_limite_expira_a_transacao(): void
    {
        $terminal = $this->terminal(['demora_segundos' => 600, 'tempo_limite_segundos' => 60]);
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 20, 'method' => 'credit']);
        DB::table('tef_transactions')->where('id', $tx['id'])->update(['started_at' => now()->subMinutes(5)]);
        $this->assertSame('expired', $this->tef->status($this->tenant, $tx['id'])['status']);
    }

    public function test_cancelamento_e_estorno(): void
    {
        $terminal = $this->terminal();
        $cancelada = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 30, 'method' => 'credit']);
        $this->assertSame('cancelled', $this->tef->cancel($this->admin, $this->tenant, $cancelada['id'], 'Erro do operador')['status']);

        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 30, 'method' => 'credit']);
        $estorno = $this->tef->refund($this->admin, $this->tenant, $tx['id'], 10, 'Devolução parcial');
        $this->assertSame('approved', $estorno['status']);
        $this->assertSame('refund', $estorno['kind']);
        $this->assertSame($tx['id'], $estorno['parent_id']);

        $this->expectExceptionMessage('passa do valor da transação');
        $this->tef->refund($this->admin, $this->tenant, $tx['id'], 25, 'Demais');
    }

    public function test_devolucao_do_pdv_estorna_no_cartao(): void
    {
        $terminal = $this->terminal();
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 45, 'method' => 'credit']);
        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 3, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 45, 'tef_transaction_id' => $tx['id']]],
        ]);
        $item = DB::table('service_order_items')->where('service_order_id', $sale['id'])->first();

        $out = $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $item->id, 'quantity' => 1]], 'card', 'Cliente desistiu', null);
        $this->assertNull($out['refund_error']);
        $this->assertSame(15.0, (float) $out['tef_refund']['amount']);
        $this->assertSame('refund', $out['tef_refund']['kind']);
        $this->assertSame(0.0, (float) $out['credit_balance']);
        $this->assertEquals(48, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
    }

    public function test_devolucao_no_cartao_exige_pagamento_na_maquininha(): void
    {
        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'cash', 'amount' => 15]],
        ]);
        $item = DB::table('service_order_items')->where('service_order_id', $sale['id'])->first();
        $this->expectException(InvalidArgumentException::class);
        $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $item->id, 'quantity' => 1]], 'card', null, null);
    }

    public function test_provedores_sem_driver_nao_podem_ser_salvos_e_aparecem_como_em_breve(): void
    {
        $providers = collect($this->tef->providers())->keyBy('provider');
        $this->assertTrue($providers['simulado']['available']);
        $this->assertFalse($providers['agente_local']['available']);

        $this->expectException(TefException::class);
        $this->terminal(extra: ['provider' => 'agente_local', 'name' => 'Pinpad']);
    }

    public function test_credenciais_ficam_cifradas_e_nunca_voltam_para_a_tela(): void
    {
        $terminal = $this->terminal(extra: ['credentials' => ['access_token' => 'segredo-123']]);
        $this->assertArrayNotHasKey('credentials', $terminal);
        $raw = (string) DB::table('tef_terminals')->where('id', $terminal['id'])->value('credentials');
        $this->assertStringNotContainsString('segredo-123', $raw);
        $this->assertStringContainsString('enc:', $raw);
    }

    public function test_maquininha_com_venda_aprovada_e_desativada_em_vez_de_apagada(): void
    {
        $terminal = $this->terminal();
        $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 10, 'method' => 'debit']);
        $this->tef->deleteTerminal($this->tenant, $terminal['id']);
        $row = DB::table('tef_terminals')->where('id', $terminal['id'])->first();
        $this->assertNotNull($row);
        $this->assertFalse((bool) $row->is_active);
    }

    public function test_conciliacao_grava_taxa_liquido_e_data_do_credito(): void
    {
        $terminal = $this->terminal();
        $credito = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 100, 'method' => 'credit']);
        $debito = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 200, 'method' => 'debit']);

        $hoje = now()->toDateString();
        $report = $this->tef->reconcile($this->tenant, $hoje);
        $line = $report['terminals'][0];
        $this->assertSame(2, $line['count']);
        $this->assertSame(2, $line['settled']);
        $this->assertSame([], $line['missing']);
        // 2,5% no crédito e 1,5% no débito, como a maquininha simulada informa
        $this->assertSame(5.5, $line['fees']);
        $this->assertSame(294.5, $line['net']);

        $row = DB::table('tef_transactions')->where('id', $credito['id'])->first();
        $this->assertSame(2.5, (float) $row->fee_amount);
        $this->assertSame(97.5, (float) $row->net_amount);
        $this->assertSame(now()->addDays(30)->toDateString(), $row->settlement_date);
        $this->assertNotNull($row->settled_at);
        $this->assertSame(now()->addDay()->toDateString(), DB::table('tef_transactions')->where('id', $debito['id'])->value('settlement_date'));

        $saved = $this->tef->reconciliation($this->tenant, $hoje);
        $this->assertSame(300.0, $saved['totals']['sales']);
        $this->assertSame(5.5, $saved['totals']['fees']);
        $this->assertSame(2, $saved['totals']['settled']);
        $this->assertCount(2, $saved['transactions']);
    }

    public function test_conciliacao_aponta_cartao_lancado_sem_maquininha(): void
    {
        $this->terminal();
        $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 2, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 30]],
        ]);
        $report = $this->tef->reconciliation($this->tenant, now()->toDateString());
        $this->assertCount(1, $report['cards_without_tef']);
        $this->assertSame(30.0, $report['cards_without_tef'][0]['amount']);
    }

    public function test_fechamento_de_caixa_confere_o_cartao_com_a_maquininha(): void
    {
        $terminal = $this->terminal();
        $reg = $this->pdv->openRegister($this->admin, $this->tenant, $this->store, 0);
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 45, 'method' => 'credit', 'cash_register_id' => $reg['id']]);
        $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'cash_register_id' => $reg['id'],
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 3, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 45, 'tef_transaction_id' => $tx['id']]],
        ]);
        $s = $this->pdv->summary($reg['id']);
        $this->assertSame(45.0, $s['tef']['sales']);
        $this->assertSame(45.0, $s['tef']['pdv_card_total']);
        $this->assertSame(0.0, $s['tef']['difference']);

        // Cartão lançado na mão, sem maquininha: a diferença aparece no fechamento
        $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store, 'cash_register_id' => $reg['id'],
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'debit_card', 'amount' => 15]],
        ]);
        $this->assertSame(15.0, $this->pdv->summary($reg['id'])['tef']['difference']);
    }

    public function test_conciliacao_de_provedor_sem_liquidacao_devolve_o_aviso(): void
    {
        // Um provedor que não informa liquidação cai no erro da interface, sem quebrar a tela
        $terminal = $this->terminal();
        $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 10, 'method' => 'debit']);
        DB::table('tef_terminals')->where('id', $terminal['id'])->update(['provider' => 'sem_driver']);
        $line = $this->tef->reconcile($this->tenant, now()->toDateString())['terminals'][0];
        $this->assertNotNull($line['error']);
        $this->assertSame(0, $line['settled']);
    }

    public function test_nfce_leva_bandeira_autorizacao_e_integracao_do_tef(): void
    {
        $terminal = $this->terminal(['cnpj_credenciadora' => '12.345.678/0001-95', 'bandeira' => 'Visa']);
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 45, 'method' => 'credit', 'installments' => 2]);
        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 3, 'unit_price' => 15]],
            'payments' => [['method' => 'credit_card', 'amount' => 45, 'installments' => 2, 'tef_transaction_id' => $tx['id']]],
        ]);
        DB::table('products')->where('id', $this->product)->update(['ncm' => '6109.10.00']);

        $order = DB::table('service_orders')->where('id', $sale['id'])->first();
        $config = (object) ['cnpj' => '12345678000195', 'ambiente' => 'homologacao', 'nfe_provider' => 'focus_nfe', 'nfe_api_key' => 'x', 'is_active' => true];
        $payload = app(FiscalService::class)->payload($order, $config, null);
        $pay = $payload['formas_pagamento'][0];
        $this->assertSame('03', $pay['forma_pagamento']);
        $this->assertSame('1', $pay['tipo_integracao']);
        $this->assertSame('01', $pay['bandeira_operadora']);
        $this->assertSame($tx['authorization_code'], $pay['numero_autorizacao']);
        $this->assertSame('12345678000195', $pay['cnpj_credenciadora']);

        // Cartão lançado na mão: integração "não integrado" e nenhum dado de maquininha
        $manual = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'debit_card', 'amount' => 15]],
        ]);
        $manualPay = app(FiscalService::class)->payload(DB::table('service_orders')->where('id', $manual['id'])->first(), $config, null)['formas_pagamento'][0];
        $this->assertSame('2', $manualPay['tipo_integracao']);
        $this->assertArrayNotHasKey('bandeira_operadora', $manualPay);
    }

    public function test_bandeira_desconhecida_vira_outros(): void
    {
        $terminal = $this->terminal(['bandeira' => 'Bandeira Regional']);
        $tx = $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 15, 'method' => 'debit']);
        $sale = $this->pdv->saveSale($this->admin, [
            'tenant_id' => $this->tenant, 'store_id' => $this->store,
            'items' => [['product_id' => $this->product, 'description' => 'Camiseta', 'quantity' => 1, 'unit_price' => 15]],
            'payments' => [['method' => 'debit_card', 'amount' => 15, 'tef_transaction_id' => $tx['id']]],
        ]);
        DB::table('products')->where('id', $this->product)->update(['ncm' => '6109.10.00']);
        $config = (object) ['cnpj' => '12345678000195', 'ambiente' => 'homologacao', 'nfe_provider' => 'focus_nfe', 'nfe_api_key' => 'x', 'is_active' => true];
        $pay = app(FiscalService::class)->payload(DB::table('service_orders')->where('id', $sale['id'])->first(), $config, null)['formas_pagamento'][0];
        $this->assertSame('99', $pay['bandeira_operadora']);
    }

    public function test_sem_comunicacao_marca_erro_na_maquininha(): void
    {
        $terminal = $this->terminal(['resultado' => 'sem_comunicacao']);
        try {
            $this->tef->start($this->admin, $this->tenant, ['terminal_id' => $terminal['id'], 'amount' => 10, 'method' => 'credit']);
            $this->fail('Era esperada uma exceção de comunicação.');
        } catch (TefException $e) {
            $this->assertStringContainsString('comunicação', $e->getMessage());
        }
        $this->assertNotEmpty(DB::table('tef_terminals')->where('id', $terminal['id'])->value('last_error'));
        $this->assertSame('error', DB::table('tef_transactions')->where('tenant_id', $this->tenant)->value('status'));
    }
}
