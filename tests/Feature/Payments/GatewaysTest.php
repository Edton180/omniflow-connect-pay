<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Payments;

use App\Data\Schema;
use App\Services\Payments\GatewayConfig;
use App\Services\Payments\PaymentManager;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Cada gateway: gera a cobrança com os dados certos e, quando o webhook chega, consulta o gateway
 * e dá baixa na fatura uma única vez (a empresa volta a ficar ativa).
 */
class GatewaysTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $invoice;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.url' => 'https://app.teste.dev']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja Azul', 'slug' => 'loja-azul', 'cnpj_cpf' => '11222333000181', 'whatsapp' => '5511988887777', 'is_active' => false, 'subscription_status' => 'expired', 'created_at' => now(), 'updated_at' => now()]);
        $user = Schema::newId();
        DB::table('users')->insert(['id' => $user, 'name' => 'Ana', 'email' => 'ana@loja.dev', 'password' => 'x', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $user, 'tenant_id' => $this->tenant, 'role' => 'tenant_admin']);
        $this->invoice = Schema::newId();
        DB::table('invoices')->insert(['id' => $this->invoice, 'tenant_id' => $this->tenant, 'amount' => 49.9, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(5), 'description' => 'Plano Pro', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function gateway(string $name, array $config): void
    {
        DB::table('payment_gateways')->insert(['id' => Schema::newId(), 'tenant_id' => null, 'gateway_name' => $name, 'is_active' => true,
            'config' => json_encode(GatewayConfig::protect($config)), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function checkout(string $gateway, string $method): array
    {
        return app(PaymentManager::class)->checkout((array) DB::table('invoices')->where('id', $this->invoice)->first(), $gateway, $method);
    }

    private function assertPaidOnce(string $gateway, array $webhook, array $headers = []): void
    {
        $this->postJson('/api/webhooks/pagamentos/'.$gateway, $webhook, $headers)->assertOk();
        $this->postJson('/api/webhooks/pagamentos/'.$gateway, $webhook, $headers)->assertOk(); // repetido
        $this->assertSame('paid', DB::table('invoices')->where('id', $this->invoice)->value('status'), $gateway);
        $this->assertSame(1, DB::table('payments')->where('tenant_id', $this->tenant)->count(), $gateway);
        $t = DB::table('tenants')->where('id', $this->tenant)->first();
        $this->assertTrue((bool) $t->is_active);
        $this->assertSame('active', $t->subscription_status);
    }

    public function test_asaas_pix(): void
    {
        $this->gateway('asaas', ['api_key' => '$aact_x', 'webhook_token' => 'tok']);
        Http::fake([
            'api.asaas.com/v3/customers' => Http::response(['id' => 'cus_1']),
            'api.asaas.com/v3/payments' => Http::response(['id' => 'pay_1', 'invoiceUrl' => 'https://asaas/i/1', 'dueDate' => '2026-12-01']),
            'api.asaas.com/v3/payments/pay_1/pixQrCode' => Http::response(['payload' => '000201PIX', 'encodedImage' => 'QUJD']),
            'api.asaas.com/v3/payments/pay_1' => Http::response(['id' => 'pay_1', 'status' => 'RECEIVED']),
        ]);
        $c = $this->checkout('asaas', 'pix');
        $this->assertSame('000201PIX', $c['qr_code']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v3/payments') && $r['billingType'] === 'PIX' && $r['value'] == 49.9 && $r['externalReference'] === $this->invoice);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v3/customers') && $r['cpfCnpj'] === '11222333000181');
        $this->postJson('/api/webhooks/pagamentos/asaas', ['payment' => ['id' => 'pay_1']], ['asaas-access-token' => 'errado'])->assertStatus(401);
        $this->assertPaidOnce('asaas', ['event' => 'PAYMENT_RECEIVED', 'payment' => ['id' => 'pay_1']], ['asaas-access-token' => 'tok']);
    }

    public function test_mercadopago_pix(): void
    {
        $this->gateway('mercadopago', ['access_token' => 'APP_USR-1']);
        Http::fake([
            'api.mercadopago.com/v1/payments' => Http::response(['id' => 777, 'point_of_interaction' => ['transaction_data' => ['qr_code' => 'MPPIX', 'qr_code_base64' => 'QUJD', 'ticket_url' => 'https://mp/t']]]),
            'api.mercadopago.com/v1/payments/777' => Http::response(['id' => 777, 'status' => 'approved', 'external_reference' => $this->invoice]),
        ]);
        $this->assertSame('MPPIX', $this->checkout('mercadopago', 'pix')['qr_code']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v1/payments') && $r['payment_method_id'] === 'pix' && $r['payer']['identification']['type'] === 'CNPJ'
            && $r['notification_url'] === 'https://app.teste.dev/api/webhooks/pagamentos/mercadopago' && $r->hasHeader('X-Idempotency-Key'));
        $this->assertPaidOnce('mercadopago', ['type' => 'payment', 'data' => ['id' => '777']]);
    }

    public function test_stripe_card_with_signature(): void
    {
        $this->gateway('stripe', ['secret_key' => 'sk_test_1', 'webhook_secret' => 'whsec_1']);
        Http::fake([
            'api.stripe.com/v1/checkout/sessions' => Http::response(['id' => 'cs_1', 'url' => 'https://checkout.stripe.com/cs_1']),
            'api.stripe.com/v1/checkout/sessions/cs_1' => Http::response(['id' => 'cs_1', 'payment_status' => 'paid']),
        ]);
        $this->assertSame('https://checkout.stripe.com/cs_1', $this->checkout('stripe', 'card')['checkout_url']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/checkout/sessions') && $r['line_items'][0]['price_data']['unit_amount'] == 4990 && $r['client_reference_id'] === $this->invoice);
        $body = ['type' => 'checkout.session.completed', 'data' => ['object' => ['id' => 'cs_1']]];
        $t = time();
        $sig = 't='.$t.',v1='.hash_hmac('sha256', $t.'.'.json_encode($body), 'whsec_1');
        $this->postJson('/api/webhooks/pagamentos/stripe', $body, ['Stripe-Signature' => 't='.$t.',v1=errada'])->assertStatus(401);
        $this->assertPaidOnce('stripe', $body, ['Stripe-Signature' => $sig]);
    }

    public function test_openpix_pix(): void
    {
        $this->gateway('openpix', ['app_id' => 'Q2xp']);
        Http::fake([
            'api.openpix.com.br/api/v1/charge' => Http::response(['charge' => ['brCode' => 'OPPIX', 'qrCodeImage' => 'https://op/qr.png', 'paymentLinkUrl' => 'https://op/p']]),
            'api.openpix.com.br/api/v1/charge/*' => Http::response(['charge' => ['status' => 'COMPLETED']]),
        ]);
        $c = $this->checkout('openpix', 'pix');
        $this->assertSame('OPPIX', $c['qr_code']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/charge') && $r['value'] === 4990);
        $this->assertPaidOnce('openpix', ['event' => 'OPENPIX:CHARGE_COMPLETED', 'charge' => ['correlationID' => $c['external_id']]]);
    }

    public function test_pagarme_pix(): void
    {
        $this->gateway('pagarme', ['secret_key' => 'sk_test_1']);
        Http::fake([
            'api.pagar.me/core/v5/orders' => Http::response(['id' => 'or_1', 'charges' => [['last_transaction' => ['qr_code' => 'PGPIX', 'qr_code_url' => 'https://pg/qr']]]]),
            'api.pagar.me/core/v5/orders/or_1' => Http::response(['id' => 'or_1', 'status' => 'paid']),
        ]);
        $this->assertSame('PGPIX', $this->checkout('pagarme', 'pix')['qr_code']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/orders') && $r['payments'][0]['payment_method'] === 'pix' && $r['customer']['type'] === 'company' && $r['items'][0]['amount'] === 4990);
        $this->assertPaidOnce('pagarme', ['type' => 'order.paid', 'data' => ['id' => 'or_1']]);
    }

    public function test_pagbank_pix(): void
    {
        $this->gateway('pagbank', ['token' => 'TK']);
        Http::fake([
            'api.pagseguro.com/orders' => Http::response(['id' => 'ORDE_1', 'qr_codes' => [['text' => 'PBPIX', 'links' => [['rel' => 'QRCODE.PNG', 'href' => 'https://pb/qr.png']]]]]),
            'api.pagseguro.com/orders/ORDE_1' => Http::response(['id' => 'ORDE_1', 'reference_id' => $this->invoice, 'charges' => [['status' => 'PAID']]]),
        ]);
        $c = $this->checkout('pagbank', 'pix');
        $this->assertSame('https://pb/qr.png', $c['qr_code_image']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/orders') && $r['customer']['tax_id'] === '11222333000181' && $r['qr_codes'][0]['amount']['value'] === 4990);
        $body = ['id' => 'ORDE_1', 'charges' => [['status' => 'PAID']]];
        $this->assertPaidOnce('pagbank', $body, ['x-authenticity-token' => hash('sha256', 'TK-'.json_encode($body))]);
    }

    public function test_sumup_pagina_hospedada_e_baixa_pelo_aviso(): void
    {
        $this->gateway('sumup', ['api_key' => 'sup_sk_1', 'merchant_code' => 'MCODE']);
        Http::fake([
            'api.sumup.com/v0.1/checkouts' => Http::response([
                'id' => 'CHK-1', 'status' => 'PENDING', 'hosted_checkout_url' => 'https://pay.sumup.com/b2c/CHK1',
            ], 201),
            'api.sumup.com/v0.1/checkouts/CHK-1' => Http::response(['id' => 'CHK-1', 'status' => 'PAID']),
        ]);

        $c = $this->checkout('sumup', 'card');
        $this->assertSame('https://pay.sumup.com/b2c/CHK1', $c['checkout_url']);

        // O cartão nunca passa pelo servidor: a cobrança só cria a página hospedada.
        Http::assertSent(function (Request $r) {
            if (! str_ends_with($r->url(), '/v0.1/checkouts')) {
                return true;
            }

            return $r['amount'] === 49.9
                && $r['currency'] === 'BRL'
                && $r['merchant_code'] === 'MCODE'
                && $r['hosted_checkout']['enabled'] === true
                && str_contains((string) $r['return_url'], '/api/webhooks/pagamentos/sumup')
                && ! isset($r['card']);
        });

        $this->assertPaidOnce('sumup', ['event_type' => 'CHECKOUT_STATUS_CHANGED', 'id' => 'CHK-1']);
    }

    public function test_paypal_captures_approved_order(): void
    {
        $this->gateway('paypal', ['client_id' => 'cid', 'client_secret' => 'sec']);
        $captured = false;
        Http::fake(function (Request $r) use (&$captured) {
            $u = $r->url();

            return match (true) {
                str_ends_with($u, '/v1/oauth2/token') => Http::response(['access_token' => 'A21', 'expires_in' => 3600]),
                str_ends_with($u, '/v2/checkout/orders') => Http::response(['id' => 'ORD1', 'links' => [['rel' => 'payer-action', 'href' => 'https://paypal/pay']]]),
                str_ends_with($u, '/capture') => (function () use (&$captured) {
                    $captured = true;

                    return Http::response(['status' => 'COMPLETED']);
                })(),
                str_ends_with($u, '/v2/checkout/orders/ORD1') => Http::response(['status' => $captured ? 'COMPLETED' : 'APPROVED']),
                default => Http::response([], 404),
            };
        });
        $this->assertSame('https://paypal/pay', $this->checkout('paypal', 'card')['checkout_url']);
        $this->assertPaidOnce('paypal', ['event_type' => 'CHECKOUT.ORDER.APPROVED', 'resource' => ['id' => 'ORD1']]);
        $this->assertTrue($captured);
    }

    public function test_cryptomus_signed_webhook(): void
    {
        $this->gateway('cryptomus', ['merchant_id' => 'm1', 'api_key' => 'k1']);
        Http::fake([
            'api.cryptomus.com/v1/payment' => Http::response(['result' => ['uuid' => 'u-1', 'url' => 'https://pay.cryptomus.com/u-1']]),
            'api.cryptomus.com/v1/payment/info' => Http::response(['result' => ['payment_status' => 'paid']]),
        ]);
        $this->assertSame('https://pay.cryptomus.com/u-1', $this->checkout('cryptomus', 'crypto')['checkout_url']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v1/payment') && $r->hasHeader('sign', md5(base64_encode($r->body()).'k1')));
        $data = ['uuid' => 'u-1', 'status' => 'paid'];
        $data['sign'] = md5(base64_encode(json_encode(['uuid' => 'u-1', 'status' => 'paid'])).'k1');
        $this->postJson('/api/webhooks/pagamentos/cryptomus', ['uuid' => 'u-1', 'status' => 'paid', 'sign' => 'x'])->assertStatus(401);
        $this->assertPaidOnce('cryptomus', $data);
    }

    public function test_cakto_checks_secret_and_amount(): void
    {
        $this->gateway('cakto', ['secret_key' => 's3', 'checkout_url' => 'https://pay.cakto.com.br/abc']);
        $c = $this->checkout('cakto', 'checkout');
        $this->assertStringContainsString('ref='.$this->invoice, $c['checkout_url']);
        $this->postJson('/api/webhooks/pagamentos/cakto', ['secret' => 'errado', 'event' => 'purchase_approved', 'data' => ['refId' => $this->invoice]])->assertStatus(401);
        $this->postJson('/api/webhooks/pagamentos/cakto', ['secret' => 's3', 'event' => 'purchase_approved', 'data' => ['refId' => $this->invoice, 'amount' => 10]])->assertStatus(500);
        $this->assertSame('pending', DB::table('invoices')->where('id', $this->invoice)->value('status'));
        $this->assertPaidOnce('cakto', ['secret' => 's3', 'event' => 'purchase_approved', 'data' => ['id' => 'ck1', 'refId' => $this->invoice, 'amount' => 49.9]]);
    }

    public function test_efi_pix_with_certificate(): void
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048]);
        $cert = openssl_csr_sign(openssl_csr_new(['commonName' => 'efi'], $key), null, $key, 1);
        openssl_x509_export($cert, $pemCert);
        openssl_pkey_export($key, $pemKey);
        $this->gateway('efi', ['client_id' => 'Client_Id', 'client_secret' => 'Client_Secret', 'certificate' => $pemCert.$pemKey, 'pix_key' => 'pix@loja.dev']);
        Http::fake([
            'pix.api.efipay.com.br/oauth/token' => Http::response(['access_token' => 'tk', 'expires_in' => 3600]),
            'pix.api.efipay.com.br/v2/cob/*' => fn (Request $r) => $r->method() === 'PUT'
                ? Http::response(['loc' => ['id' => 9], 'pixCopiaECola' => 'EFIPIX'])
                : Http::response(['status' => 'CONCLUIDA']),
            'pix.api.efipay.com.br/v2/loc/9/qrcode' => Http::response(['qrcode' => 'EFIPIX', 'imagemQrcode' => 'data:image/png;base64,QUJD']),
        ]);
        $c = $this->checkout('efi', 'pix');
        $this->assertSame('EFIPIX', $c['qr_code']);
        Http::assertSent(fn (Request $r) => $r->method() === 'PUT' && $r['valor']['original'] === '49.90' && $r['devedor']['cnpj'] === '11222333000181');
        $this->assertPaidOnce('efi', ['pix' => [['txid' => $c['external_id'], 'valor' => '49.90']]]);
    }
}
