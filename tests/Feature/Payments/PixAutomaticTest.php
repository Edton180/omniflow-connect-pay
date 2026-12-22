<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Payments;

use App\Data\Schema;
use App\Services\Payments\GatewayConfig;
use App\Services\Payments\PaymentException;
use App\Services\Payments\PixAutomatic;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Pix Automático do plano: QR Code que paga e autoriza, ativação pelo webhook e renovação sozinha. */
class PixAutomaticTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $invoice;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja Azul', 'slug' => 'loja-azul', 'cnpj_cpf' => '11222333000181', 'subscription_status' => 'active', 'expiry_date' => now()->addDays(4), 'created_at' => now(), 'updated_at' => now()]);
        $user = Schema::newId();
        DB::table('users')->insert(['id' => $user, 'name' => 'Ana', 'email' => 'ana@loja.dev', 'password' => 'x', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $user, 'tenant_id' => $this->tenant, 'role' => 'tenant_admin']);
        $this->invoice = Schema::newId();
        DB::table('invoices')->insert(['id' => $this->invoice, 'tenant_id' => $this->tenant, 'amount' => 99.9, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(4), 'description' => 'Plano Pro', 'metadata' => json_encode(['billing_period' => 'monthly']), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_gateways')->insert(['id' => Schema::newId(), 'tenant_id' => null, 'gateway_name' => 'asaas', 'is_active' => true,
            'config' => json_encode(GatewayConfig::protect(['api_key' => '$aact_x', 'webhook_token' => 'tok'])), 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_autoriza_ativa_pelo_webhook_e_cobra_a_renovacao_sozinho(): void
    {
        Http::fake([
            'api.asaas.com/v3/customers' => Http::response(['id' => 'cus_1']),
            'api.asaas.com/v3/pix/automatic/authorizations' => Http::response(['id' => 'aut_1', 'status' => 'CREATED', 'payload' => '000201AUT', 'encodedImage' => 'QUJD']),
            'api.asaas.com/v3/payments' => Http::response(['id' => 'pay_2', 'dueDate' => '2027-01-01']),
            'api.asaas.com/v3/payments/pay_2' => Http::response(['id' => 'pay_2', 'status' => 'RECEIVED']),
        ]);
        $pix = app(PixAutomatic::class);
        $this->assertTrue($pix->state($this->tenant)['available']);

        $r = $pix->start($this->tenant);
        $this->assertSame(['status' => 'CREATED', 'qr_code' => '000201AUT', 'qr_code_image' => 'data:image/png;base64,QUJD'], $r);
        Http::assertSent(fn (Request $q) => str_ends_with($q->url(), '/pix/automatic/authorizations') && $q['frequency'] === 'MONTHLY'
            && $q['paymentCreationMode'] === 'MANUAL' && $q['immediateQrCode']['originalValue'] == 99.9 && $q['customerId'] === 'cus_1'
            && strlen($q['contractId']) <= 35 && $q['startDate'] === now()->addDays(4)->addMonth()->format('Y-m-d'));

        // O banco confirma: a fatura do QR Code é baixada uma vez só
        $hook = ['event' => 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED', 'authorization' => ['id' => 'aut_1', 'status' => 'ACTIVE']];
        $this->postJson('/api/webhooks/pagamentos/asaas', $hook, ['asaas-access-token' => 'tok'])->assertOk();
        $this->postJson('/api/webhooks/pagamentos/asaas', $hook, ['asaas-access-token' => 'tok'])->assertOk();
        $this->assertSame('paid', DB::table('invoices')->where('id', $this->invoice)->value('status'));
        $this->assertSame(1, DB::table('payments')->where('tenant_id', $this->tenant)->count());
        $this->assertSame('ACTIVE', $pix->state($this->tenant)['authorization']['status']);

        // Renovação: fatura nova fora da janela ainda não é cobrada; dentro dela, vai na autorização
        $next = Schema::newId();
        DB::table('invoices')->insert(['id' => $next, 'tenant_id' => $this->tenant, 'amount' => 99.9, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(20), 'description' => 'Renovação', 'created_at' => now(), 'updated_at' => now()]);
        $this->assertSame(0, $pix->schedule());
        DB::table('invoices')->where('id', $next)->update(['due_date' => now()->addDays(5)]);
        $this->assertSame(1, $pix->schedule());
        $this->assertSame(0, $pix->schedule()); // não cobra duas vezes
        Http::assertSent(fn (Request $q) => str_ends_with($q->url(), '/v3/payments') && $q['pixAutomaticAuthorizationId'] === 'aut_1' && $q['billingType'] === 'PIX');
        Http::assertNotSent(fn (Request $q) => str_contains($q->url(), 'pay_2/pixQrCode'));

        $this->postJson('/api/webhooks/pagamentos/asaas', ['event' => 'PAYMENT_RECEIVED', 'payment' => ['id' => 'pay_2']], ['asaas-access-token' => 'tok'])->assertOk();
        $this->assertSame('paid', DB::table('invoices')->where('id', $next)->value('status'));
    }

    public function test_qr_pago_e_autorizacao_recusada_baixa_a_fatura_e_ativo_repetido_tenta_de_novo(): void
    {
        Http::fake([
            'api.asaas.com/v3/customers' => Http::response(['id' => 'cus_1']),
            'api.asaas.com/v3/pix/automatic/authorizations' => Http::response(['id' => 'aut_1', 'status' => 'CREATED']),
            'api.asaas.com/v3/payments/pay_qr' => Http::response(['id' => 'pay_qr', 'status' => 'RECEIVED']),
        ]);
        $pix = app(PixAutomatic::class);
        $pix->start($this->tenant);
        $h = ['asaas-access-token' => 'tok'];

        // Pagamento de outro valor (ou de outro cliente) não é ligado à fatura
        $this->postJson('/api/webhooks/pagamentos/asaas', ['event' => 'PAYMENT_RECEIVED', 'payment' => ['id' => 'pay_x', 'customer' => 'cus_1', 'billingType' => 'PIX', 'value' => 10]], $h)->assertOk();
        $this->assertFalse(DB::table('checkout_sessions')->where('external_id', 'pay_x')->exists());

        $this->postJson('/api/webhooks/pagamentos/asaas', ['event' => 'PAYMENT_RECEIVED', 'payment' => ['id' => 'pay_qr', 'customer' => 'cus_1', 'billingType' => 'PIX', 'value' => 99.9]], $h)->assertOk();
        $this->assertSame('paid', DB::table('invoices')->where('id', $this->invoice)->value('status'));
        $this->postJson('/api/webhooks/pagamentos/asaas', ['event' => 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED', 'authorization' => ['id' => 'aut_1', 'status' => 'REFUSED']], $h)->assertOk();
        $this->assertSame('paid', DB::table('invoices')->where('id', $this->invoice)->value('status'));
        $this->assertSame(1, DB::table('payments')->where('tenant_id', $this->tenant)->count());
        $this->assertNull($pix->state($this->tenant)['authorization']);

        // Autorização já gravada como ativa, mas a baixa falhou antes: o aviso repetido baixa a fatura
        $next = Schema::newId();
        DB::table('invoices')->insert(['id' => $next, 'tenant_id' => $this->tenant, 'amount' => 99.9, 'currency' => 'BRL', 'status' => 'pending', 'due_date' => now()->addDays(4), 'description' => 'Renovação', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('pix_authorizations')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'gateway' => 'asaas', 'external_id' => 'aut_9', 'status' => 'ACTIVE', 'frequency' => 'MONTHLY', 'amount' => 99.9, 'invoice_id' => $next]);
        $this->postJson('/api/webhooks/pagamentos/asaas', ['event' => 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED', 'authorization' => ['id' => 'aut_9', 'status' => 'ACTIVE']], $h)->assertOk();
        $this->assertSame('paid', DB::table('invoices')->where('id', $next)->value('status'));
    }

    public function test_cancelar_e_webhook_de_cancelamento(): void
    {
        Http::fake([
            'api.asaas.com/v3/customers' => Http::response(['id' => 'cus_1']),
            'api.asaas.com/v3/pix/automatic/authorizations' => Http::sequence()->push(['id' => 'aut_1', 'status' => 'CREATED'])->push(['id' => 'aut_2', 'status' => 'CREATED']),
            'api.asaas.com/v3/pix/automatic/authorizations/aut_1' => Http::response(['id' => 'aut_1', 'status' => 'CANCELLED']),
        ]);
        $pix = app(PixAutomatic::class);
        $pix->start($this->tenant);
        $pix->cancel($this->tenant);
        Http::assertSent(fn (Request $q) => $q->method() === 'DELETE' && str_ends_with($q->url(), '/authorizations/aut_1'));
        $this->assertNull($pix->state($this->tenant)['authorization']);
        $this->assertSame('pending', DB::table('invoices')->where('id', $this->invoice)->value('status'));

        // Cancelado pelo banco da empresa (ex.: no app)
        $pix->start($this->tenant);
        DB::table('pix_authorizations')->where('status', 'CREATED')->update(['status' => 'ACTIVE']);
        $this->postJson('/api/webhooks/pagamentos/asaas', ['event' => 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED',
            'authorization' => ['id' => 'aut_2', 'status' => 'CANCELLED', 'cancellationReason' => 'REQUESTED_BY_PAYER_USER']], ['asaas-access-token' => 'tok'])->assertOk();
        $this->assertNull($pix->state($this->tenant)['authorization']);
    }

    public function test_sem_asaas_ou_sem_fatura_explica(): void
    {
        $pix = app(PixAutomatic::class);
        DB::table('invoices')->update(['status' => 'paid']);
        try {
            $pix->start($this->tenant);
            $this->fail('sem fatura aberta deveria explicar');
        } catch (PaymentException $e) {
            $this->assertStringContainsString('fatura em aberto', $e->getMessage());
        }
        DB::table('payment_gateways')->delete();
        $this->assertFalse($pix->state($this->tenant)['available']);
        $this->expectException(PaymentException::class);
        $pix->start($this->tenant);
    }
}
