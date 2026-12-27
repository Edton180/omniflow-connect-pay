<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tenants;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\PartnerClientsFunction;
use App\Services\Payments\PartnerWallet;
use App\Services\Payments\PaymentManager;
use App\Support\Billing;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Revenda, etapa 2: planos e preços do parceiro e cobrança dos clientes pelo gateway dele. */
class PartnerBillingTest extends TestCase
{
    use RefreshDatabase;

    private string $partner;

    private string $partnerAdminId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->partner = $this->tenant('Agência Alfa', ['is_partner' => true]);
        $this->partnerAdminId = $this->user('dono@alfa.test', $this->partner);
        $this->user('root@sistema.test', $this->tenant('Master'), 'super_admin');
    }

    private function tenant(string $name, array $extra = []): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert($extra + ['id' => $id, 'name' => $name, 'slug' => Schema::newId(), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $email, string $tenant, string $role = 'tenant_admin'): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role, 'created_at' => now()]);

        return $id;
    }

    private function fn(array $body): array
    {
        $req = HttpRequest::create('/', 'POST', $body + ['tenant_id' => $this->partner]);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', 'partner-clients');
        $req->setRouteResolver(fn () => $route);

        return app(PartnerClientsFunction::class)->handle($req, new Viewer($this->partnerAdminId));
    }

    private function planAndClient(): array
    {
        $plan = $this->fn(['action' => 'save_plan', 'name' => 'Básico', 'price' => 149.9, 'billing_period' => 'monthly', 'max_users' => 4])['id'];
        $client = $this->fn(['action' => 'create', 'name' => 'Pizzaria do Zé', 'admin_name' => 'Zé', 'admin_email' => 'ze@pizzaria.test', 'admin_password' => 'senha-forte-123', 'plan_id' => $plan])['client']['id'];

        return [$plan, $client];
    }

    public function test_cliente_com_plano_do_parceiro_recebe_fatura_cobrada_pelo_parceiro(): void
    {
        [$plan, $client] = $this->planAndClient();

        $tenant = DB::table('tenants')->where('id', $client)->first();
        $this->assertSame($plan, $tenant->plan_id);
        $this->assertSame(4, (int) $tenant->max_users);
        $this->assertNotNull($tenant->expiry_date);

        $invoice = DB::table('invoices')->where('tenant_id', $client)->first();
        $this->assertSame(149.9, (float) $invoice->amount);
        $this->assertSame($this->partner, $invoice->billed_by_tenant_id);
        $this->assertSame($this->partner, PaymentManager::billingOwner($client));
        $this->assertNull(PaymentManager::billingOwner($this->partner));

        $list = $this->fn(['action' => 'plans']);
        $this->assertSame(1, $list['plans'][0]['clients']);
        $this->assertSame('Básico', $this->fn(['action' => 'list'])['clients'][0]['plan_name']);
        $this->assertCount(1, $this->fn(['action' => 'invoices'])['invoices']);
    }

    public function test_parceiro_da_baixa_manual_e_o_cliente_renova(): void
    {
        [, $client] = $this->planAndClient();
        $invoice = DB::table('invoices')->where('tenant_id', $client)->value('id');
        $before = DB::table('tenants')->where('id', $client)->value('expiry_date');

        $this->fn(['action' => 'mark_paid', 'invoice_id' => $invoice]);

        $this->assertSame('paid', DB::table('invoices')->where('id', $invoice)->value('status'));
        $this->assertSame($this->partner, DB::table('payments')->where('tenant_id', $client)->value('billed_by_tenant_id'));
        $this->assertGreaterThan(strtotime($before), strtotime(DB::table('tenants')->where('id', $client)->value('expiry_date')));
    }

    public function test_teste_gratis_nao_gera_fatura_e_troca_de_plano_cancela_a_antiga(): void
    {
        [, $client] = $this->planAndClient();
        $pro = $this->fn(['action' => 'save_plan', 'name' => 'Pro', 'price' => 299, 'billing_period' => 'yearly'])['id'];

        $res = $this->fn(['action' => 'set_plan', 'client_id' => $client, 'plan_id' => $pro, 'trial_days' => 7]);

        $this->assertNull($res['invoice_id']);
        $this->assertSame('trial', DB::table('tenants')->where('id', $client)->value('subscription_status'));
        $this->assertSame('cancelled', DB::table('invoices')->where('tenant_id', $client)->value('status'));
    }

    public function test_gateways_do_parceiro_e_aviso_de_outra_conta_nao_baixa_fatura(): void
    {
        Store::system()->insert('payment_gateways', ['tenant_id' => $this->partner, 'gateway_name' => 'asaas', 'is_active' => true, 'config' => ['api_key' => 'chave-do-parceiro']]);
        Store::system()->insert('payment_gateways', ['tenant_id' => $this->partner, 'gateway_name' => 'manual', 'is_active' => true, 'config' => []]);
        $payments = app(PaymentManager::class);

        $this->assertSame(['asaas'], array_column($payments->available($this->partner), 'gateway_name'));
        $this->assertSame('chave-do-parceiro', $payments->config('asaas', true, $this->partner)['api_key']);

        // Fatura da plataforma (empresa sem parceiro) não pode ser baixada pelo aviso do parceiro
        $own = $this->tenant('Loja direta');
        $inv = Store::system()->insert('invoices', ['tenant_id' => $own, 'amount' => 50, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(3)]);
        $this->assertNull(DB::table('invoices')->where('id', $inv['id'])->value('billed_by_tenant_id'));
        DB::table('checkout_sessions')->insert(['id' => Schema::newId(), 'invoice_id' => $inv['id'], 'gateway' => 'asaas', 'external_id' => 'pay_123', 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
        $this->assertSame('unknown', $payments->confirm('asaas', 'pay_123', null, $this->partner));
        $this->assertSame('pending', DB::table('invoices')->where('id', $inv['id'])->value('status'));
    }

    public function test_parceiro_nao_baixa_fatura_que_nao_e_dele(): void
    {
        $other = $this->tenant('Outra');
        $inv = Store::system()->insert('invoices', ['tenant_id' => $other, 'amount' => 50, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(3)]);

        $this->expectException(FunctionException::class);
        $this->fn(['action' => 'mark_paid', 'invoice_id' => $inv['id']]);
    }

    public function test_divisao_automatica_cobra_no_gateway_da_plataforma_e_separa_a_parte_do_parceiro(): void
    {
        [, $client] = $this->planAndClient();
        DB::table('tenants')->where('id', $client)->update(['cnpj_cpf' => '11222333000181']);
        DB::table('tenants')->where('id', $this->partner)->update(['partner_fee_percent' => 10]);
        Store::system()->insert('payment_gateways', ['gateway_name' => 'asaas', 'is_active' => true, 'config' => ['api_key' => 'chave-da-plataforma']]);
        Store::system()->insert('payment_gateways', ['gateway_name' => 'mercadopago', 'is_active' => true, 'config' => ['access_token' => 'x']]);

        $res = $this->fn(['action' => 'save_payout', 'mode' => 'split', 'accounts' => ['asaas' => ' wallet-do-parceiro ', 'stripe' => '']]);
        $this->assertNotEmpty($res['message']);

        $account = PaymentManager::account($client);
        $this->assertNull($account['owner']);
        $this->assertSame(['asaas' => 'wallet-do-parceiro'], $account['split']);
        $this->assertSame(90.0, $account['partner_percent']);
        $this->assertSame(['asaas'], array_column(app(PaymentManager::class)->available(null, $account['split']), 'gateway_name'));
        $this->assertSame('split', $this->fn(['action' => 'plans'])['payout']['mode']);

        Http::fake([
            '*/customers' => Http::response(['id' => 'cus_1']),
            '*/payments' => Http::response(['id' => 'pay_1', 'invoiceUrl' => 'https://pagar', 'dueDate' => now()->format('Y-m-d')]),
            '*' => Http::response(['payload' => 'pix', 'encodedImage' => 'x']),
        ]);
        $invoice = (array) DB::table('invoices')->where('tenant_id', $client)->first();
        app(PaymentManager::class)->checkout($invoice, 'asaas', 'boleto');

        Http::assertSent(fn ($r) => str_ends_with($r->url(), '/payments') && $r['split'] == [['walletId' => 'wallet-do-parceiro', 'percentualValue' => 90]]);

        // Gateway sem conta do parceiro não cobra
        $this->expectException(\App\Services\Payments\PaymentException::class);
        app(PaymentManager::class)->checkout($invoice, 'mercadopago');
    }

    public function test_divisao_automatica_exige_conta_e_so_super_admin_muda_a_taxa(): void
    {
        try {
            $this->fn(['action' => 'save_payout', 'mode' => 'split', 'accounts' => []]);
            $this->fail('devia exigir a conta');
        } catch (FunctionException) {
        }

        // O parceiro não consegue mudar a própria taxa pela API de dados
        Store::as(new Viewer($this->partnerAdminId))->update('tenants', $this->partner, ['partner_fee_percent' => 0, 'partner_payout_mode' => 'split']);
        $this->assertNull(DB::table('tenants')->where('id', $this->partner)->value('partner_fee_percent'));
        $this->assertSame('own_gateway', DB::table('tenants')->where('id', $this->partner)->value('partner_payout_mode'));
    }

    private function superFn(array $body): array
    {
        $req = HttpRequest::create('/', 'POST', $body + ['tenant_id' => $this->partner]);
        $root = DB::table('users')->where('email', 'root@sistema.test')->value('id');

        return app(PartnerClientsFunction::class)->handle($req, new Viewer($root));
    }

    public function test_carteira_recarga_credita_taxa_debita_e_saldo_zerado_suspende_em_7_dias(): void
    {
        [, $client] = $this->planAndClient();
        DB::table('tenants')->where('id', $this->partner)->update(['partner_fee_percent' => 10, 'expiry_date' => now()->addMonth(), 'subscription_status' => 'active']);
        $payments = app(PaymentManager::class);

        // Recarga: fatura do próprio parceiro, paga no gateway da plataforma, não renova a assinatura dele
        $topup = $this->fn(['action' => 'wallet_topup', 'amount' => 20])['invoice_id'];
        $this->assertNull(Billing::openInvoice($this->partner));
        $expiry = DB::table('tenants')->where('id', $this->partner)->value('expiry_date');
        $payments->markPaid($topup, 'manual');
        $this->assertSame($expiry, DB::table('tenants')->where('id', $this->partner)->value('expiry_date'));
        $this->assertSame(20.0, $this->fn(['action' => 'wallet'])['balance']);

        // Fatura do cliente (R$ 149,90) paga: sai 10% da carteira, uma vez só
        $invoice = DB::table('invoices')->where('tenant_id', $client)->value('id');
        $this->fn(['action' => 'mark_paid', 'invoice_id' => $invoice]);
        $payments->markPaid($invoice, 'manual');
        $wallet = $this->fn(['action' => 'wallet']);
        $this->assertSame(5.01, $wallet['balance']);
        $this->assertTrue($wallet['low']);
        $this->assertCount(2, $wallet['entries']);

        // Segunda fatura zera o saldo: não cria clientes novos e, depois de 7 dias, os clientes são suspensos
        $inv2 = Store::system()->insert('invoices', ['tenant_id' => $client, 'amount' => 149.9, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(3)]);
        $payments->markPaid($inv2['id'], 'manual');
        $this->assertTrue($this->fn(['action' => 'wallet'])['empty']);
        try {
            $this->fn(['action' => 'create', 'name' => 'Outro', 'admin_name' => 'O', 'admin_email' => 'o@outro.test', 'admin_password' => 'senha-forte-123']);
            $this->fail('devia bloquear cliente novo');
        } catch (FunctionException) {
        }
        $this->assertSame(0, PartnerWallet::enforce());
        DB::table('tenants')->where('id', $this->partner)->update(['partner_wallet_empty_since' => now()->subDays(8)]);
        $this->assertSame(1, PartnerWallet::enforce());
        $this->assertSame('suspended', DB::table('tenants')->where('id', $client)->value('subscription_status'));
        $this->assertTrue(Billing::blocked($client));

        // Super admin credita: o cliente volta sozinho
        $this->superFn(['action' => 'wallet_adjust', 'amount' => 50, 'reason' => 'Crédito de boas-vindas']);
        $this->assertSame('active', DB::table('tenants')->where('id', $client)->value('subscription_status'));
        $this->assertNull(DB::table('tenants')->where('id', $client)->value('wallet_suspended_status'));
    }

    public function test_so_super_admin_ajusta_a_carteira_e_divisao_automatica_nao_usa_carteira(): void
    {
        $this->expectException(FunctionException::class);
        try {
            $this->fn(['action' => 'wallet_adjust', 'amount' => 100, 'reason' => 'eu mesmo']);
        } finally {
            DB::table('tenants')->where('id', $this->partner)->update(['partner_fee_percent' => 10, 'partner_payout_mode' => 'split']);
            $this->assertFalse($this->fn(['action' => 'wallet'])['applies']);
            $this->assertSame(0.0, (float) DB::table('tenants')->where('id', $this->partner)->value('partner_wallet_balance'));
        }
    }

    public function test_ganhos_da_plataforma_somam_divisao_automatica_e_taxa_da_carteira(): void
    {
        $client = $this->tenant('Cliente Split', ['parent_tenant_id' => $this->partner]);
        DB::table('tenants')->where('id', $this->partner)->update(['partner_payout_mode' => 'split', 'partner_fee_percent' => 10]);
        $inv = Store::system()->insert('invoices', ['tenant_id' => $client, 'amount' => 200, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(3)]);
        app(PaymentManager::class)->markPaid($inv['id'], 'manual');
        $meta = json_decode((string) DB::table('invoices')->where('id', $inv['id'])->value('metadata'), true);
        $this->assertSame(20.0, (float) $meta['platform_fee']);

        // taxa já debitada da carteira (modo gateway do parceiro) entra junto
        DB::table('partner_wallet_entries')->insert(['id' => Schema::newId(), 'tenant_id' => $this->partner, 'kind' => 'fee', 'amount' => -5.5, 'balance_after' => 0, 'description' => 'Taxa', 'created_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
        $e = \App\Services\Payments\PartnerWallet::earnings()[$this->partner];
        $this->assertSame(25.5, $e['total']);
        $this->assertSame(25.5, $e['month']);
    }
}
