<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Payments;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Cobranças que a empresa faz aos seus clientes pelo gateway dela: as credenciais ficam
 * cifradas e só por ação do servidor, a cobrança vai para a conta a receber e o webhook
 * da empresa dá baixa uma única vez, sem uma empresa enxergar a outra.
 */
class CustomerChargesTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $other;

    private string $admin;

    private string $otherAdmin;

    private string $receivable;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.url' => 'https://app.teste.dev']);
        [$this->tenant, $this->admin] = $this->company('Loja Azul', 'azul');
        [$this->other, $this->otherAdmin] = $this->company('Loja Verde', 'verde');

        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $this->tenant, 'name' => 'Maria Cliente', 'phone' => '5511977776666',
            'email' => 'maria@cliente.dev', 'custom_fields' => json_encode(['cpf' => '529.982.247-25']), 'created_at' => now(), 'updated_at' => now()]);
        $this->receivable = Schema::newId();
        DB::table('accounts_receivable')->insert(['id' => $this->receivable, 'tenant_id' => $this->tenant, 'contact_id' => $contact, 'amount' => 120.5,
            'due_date' => now()->addDays(10)->format('Y-m-d'), 'installment_number' => 2, 'total_installments' => 3, 'status' => 'pending',
            'created_at' => now(), 'updated_at' => now()]);
    }

    /** @return array{0:string,1:string} empresa e administrador */
    private function company(string $name, string $slug): array
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => $name, 'slug' => $slug, 'is_active' => true,
            'subscription_status' => 'active', 'max_users' => 10, 'created_at' => now(), 'updated_at' => now()]);
        $admin = Schema::newId();
        DB::table('users')->insert(['id' => $admin, 'name' => 'Adm', 'email' => "adm@{$slug}.dev", 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $admin, 'tenant_id' => $tenant, 'full_name' => 'Adm']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $admin, 'tenant_id' => $tenant, 'role' => 'tenant_admin']);

        return [$tenant, $admin];
    }

    private function saveAsaas(): void
    {
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/customer-charges', ['action' => 'gateway-save', 'gateway' => 'asaas',
            'credentials' => ['mode' => 'production', 'api_key' => '$aact_loja', 'webhook_token' => 'tok-loja'], 'is_active' => true])
            ->assertOk()->assertJsonPath('webhook_url', "https://app.teste.dev/api/webhooks/pagamentos/asaas/{$this->tenant}");
    }

    private function fakeAsaas(string ...$statuses): void
    {
        $status = Http::sequence();
        foreach ($statuses ?: ['PENDING'] as $s) {
            $status->push(['id' => 'pay_9', 'status' => $s]);
        }
        Http::fake([
            'api.asaas.com/v3/customers' => Http::response(['id' => 'cus_9']),
            'api.asaas.com/v3/payments' => Http::response(['id' => 'pay_9', 'invoiceUrl' => 'https://asaas/i/9', 'dueDate' => now()->addDays(10)->format('Y-m-d')]),
            'api.asaas.com/v3/payments/pay_9/pixQrCode' => Http::response(['payload' => '000201PIXLOJA', 'encodedImage' => 'QUJD']),
            'api.asaas.com/v3/payments/pay_9' => $status,
        ]);
    }

    public function test_gateway_da_empresa_fica_cifrado_e_isolado(): void
    {
        $this->saveAsaas();
        $row = DB::table('payment_gateways')->where('tenant_id', $this->tenant)->where('gateway_name', 'asaas')->first();
        $this->assertNotNull($row);
        $this->assertStringNotContainsString('$aact_loja', (string) $row->config);

        $this->postJson('/api/functions/customer-charges', ['action' => 'gateway-get', 'gateway' => 'asaas'])
            ->assertOk()->assertJsonPath('configured', true)->assertJsonMissing(['api_key' => '$aact_loja']);

        // Ligar/desligar mantém as credenciais
        $this->postJson('/api/functions/customer-charges', ['action' => 'gateway-save', 'gateway' => 'asaas', 'credentials' => [], 'is_active' => false])->assertOk();
        $config = json_decode((string) DB::table('payment_gateways')->where('id', $row->id)->value('config'), true);
        $this->assertSame('production', $config['mode']);
        $this->assertArrayHasKey('api_key', $config);

        // A outra empresa não vê nem usa o gateway da Loja Azul
        $this->actingAs(User::find($this->otherAdmin));
        $this->postJson('/api/functions/customer-charges', ['action' => 'gateways'])->assertOk()->assertJsonCount(0, 'gateways');
        $this->postJson('/api/functions/customer-charges', ['action' => 'gateways', 'tenantId' => $this->tenant])->assertStatus(404);
        $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $this->receivable])->assertStatus(404);
    }

    public function test_cobra_o_cliente_e_o_webhook_da_baixa_uma_vez(): void
    {
        $this->saveAsaas();
        $this->fakeAsaas('RECEIVED', 'RECEIVED');

        $res = $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $this->receivable, 'gateway' => 'asaas', 'method' => 'pix'])
            ->assertOk()->assertJsonPath('receivable.pix_code', '000201PIXLOJA');
        // Sem canal de WhatsApp: a cobrança existe e o envio pode ser repetido depois
        $this->assertFalse($res->json('sent'));
        $this->assertNotEmpty($res->json('sendError'));

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v3/payments') && $r['billingType'] === 'PIX' && $r['value'] == 120.5
            && $r['externalReference'] === $this->receivable && $r->header('access_token')[0] === '$aact_loja');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v3/customers') && $r['cpfCnpj'] === '52998224725' && $r['name'] === 'Maria Cliente');

        $row = DB::table('accounts_receivable')->where('id', $this->receivable)->first();
        $this->assertSame('asaas', $row->gateway);
        $this->assertSame('pay_9', $row->gateway_charge_id);

        $url = "/api/webhooks/pagamentos/asaas/{$this->tenant}";
        $body = ['event' => 'PAYMENT_RECEIVED', 'payment' => ['id' => 'pay_9']];
        $this->postJson($url, $body, ['asaas-access-token' => 'errado'])->assertStatus(401);
        $this->postJson($url, $body, ['asaas-access-token' => 'tok-loja'])->assertOk();
        $paidAt = DB::table('accounts_receivable')->where('id', $this->receivable)->value('paid_at');
        $this->postJson($url, $body, ['asaas-access-token' => 'tok-loja'])->assertOk(); // repetido

        $row = DB::table('accounts_receivable')->where('id', $this->receivable)->first();
        $this->assertSame('paid', $row->status);
        $this->assertSame($paidAt, $row->paid_at);
        $this->assertSame($this->tenant, DB::table('webhook_logs')->where('status', 'processed')->value('tenant_id'));
        // Nenhuma fatura da plataforma foi mexida
        $this->assertSame(0, DB::table('payments')->count());
    }

    public function test_webhook_de_outra_empresa_nao_baixa(): void
    {
        $this->saveAsaas();
        $this->fakeAsaas('RECEIVED', 'RECEIVED');
        $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $this->receivable, 'gateway' => 'asaas', 'send' => false])->assertOk();

        // A Loja Verde não tem Asaas: o endereço dela não aceita o aviso
        $this->postJson("/api/webhooks/pagamentos/asaas/{$this->other}", ['payment' => ['id' => 'pay_9']], ['asaas-access-token' => 'tok-loja'])->assertStatus(404);
        $this->assertSame('pending', DB::table('accounts_receivable')->where('id', $this->receivable)->value('status'));
    }

    public function test_conferencia_agendada_e_baixa_manual(): void
    {
        $this->saveAsaas();
        $this->fakeAsaas('PENDING', 'CONFIRMED');
        $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $this->receivable, 'gateway' => 'asaas', 'send' => false])->assertOk();

        $this->postJson('/api/functions/customer-charges', ['action' => 'check', 'receivableId' => $this->receivable])->assertOk()->assertJsonPath('paid', false);

        $this->artisan('payments:check-pending')->assertSuccessful();
        $this->assertSame('paid', DB::table('accounts_receivable')->where('id', $this->receivable)->value('status'));

        // Baixa manual de outra parcela, uma vez só
        $id = Schema::newId();
        DB::table('accounts_receivable')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'amount' => 50, 'due_date' => now()->format('Y-m-d'),
            'installment_number' => 1, 'total_installments' => 1, 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
        $this->postJson('/api/functions/customer-charges', ['action' => 'pay', 'receivableId' => $id, 'method' => 'cash'])->assertOk()->assertJsonPath('changed', true);
        $this->postJson('/api/functions/customer-charges', ['action' => 'pay', 'receivableId' => $id, 'method' => 'cash'])->assertOk()->assertJsonPath('changed', false);
    }

    public function test_cada_cliente_tem_o_seu_cadastro_no_asaas(): void
    {
        $this->saveAsaas();
        $other = Schema::newId();
        DB::table('contacts')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'João Cliente', 'phone' => '5511955554444',
            'email' => 'joao@cliente.dev', 'custom_fields' => json_encode(['cpf' => '111.444.777-35']), 'created_at' => now(), 'updated_at' => now()]);
        $second = Schema::newId();
        DB::table('accounts_receivable')->insert(['id' => $second, 'tenant_id' => $this->tenant, 'contact_id' => $other, 'amount' => 80,
            'due_date' => now()->addDays(5)->format('Y-m-d'), 'installment_number' => 1, 'total_installments' => 1, 'status' => 'pending',
            'created_at' => now(), 'updated_at' => now()]);
        Http::fake([
            'api.asaas.com/v3/customers' => Http::sequence()->push(['id' => 'cus_maria'])->push(['id' => 'cus_joao']),
            'api.asaas.com/v3/payments' => Http::sequence()->push(['id' => 'pay_a'])->push(['id' => 'pay_b']),
            'api.asaas.com/v3/payments/*/pixQrCode' => Http::response(['payload' => '000201PIX', 'encodedImage' => 'QUJD']),
        ]);
        $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $this->receivable, 'gateway' => 'asaas', 'send' => false])->assertOk();
        $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $second, 'gateway' => 'asaas', 'send' => false])->assertOk();

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v3/payments') && $r['customer'] === 'cus_maria' && $r['externalReference'] === $this->receivable);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v3/payments') && $r['customer'] === 'cus_joao' && $r['externalReference'] === $second);
    }

    public function test_parcela_cancelada_nao_vira_paga_e_cakto_nao_serve(): void
    {
        $this->saveAsaas();
        $this->fakeAsaas('PENDING', 'RECEIVED');
        $this->postJson('/api/functions/customer-charges', ['action' => 'charge', 'receivableId' => $this->receivable, 'gateway' => 'asaas', 'send' => false])->assertOk();
        $this->postJson('/api/functions/customer-charges', ['action' => 'cancel', 'receivableId' => $this->receivable])->assertOk();

        $this->postJson("/api/webhooks/pagamentos/asaas/{$this->tenant}", ['payment' => ['id' => 'pay_9']], ['asaas-access-token' => 'tok-loja'])->assertOk();
        $this->assertSame('cancelled', DB::table('accounts_receivable')->where('id', $this->receivable)->value('status'));

        $this->postJson('/api/functions/customer-charges', ['action' => 'gateway-save', 'gateway' => 'cakto', 'credentials' => ['secret_key' => 'x']])
            ->assertJsonPath('error', 'Gateway não suportado para cobrar clientes.');
        $this->postJson('/api/functions/customer-charges', ['action' => 'gateways'])->assertOk()
            ->assertJsonMissing(['gateway_name' => 'cakto']);
    }
}
