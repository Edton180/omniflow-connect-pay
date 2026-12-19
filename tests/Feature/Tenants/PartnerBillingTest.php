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
use App\Services\Payments\PaymentManager;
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
}
