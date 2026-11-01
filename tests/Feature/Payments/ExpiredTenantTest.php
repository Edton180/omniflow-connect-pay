<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Payments;

use App\Data\Schema;
use App\Models\User;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * Empresa vencida sem pagamento: admin e funcionários perdem o acesso às telas (402), só o admin
 * paga, os canais seguem conectados e o pagamento libera tudo de novo.
 */
class ExpiredTenantTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $plan;

    private string $root;

    private string $admin;

    private string $agent;

    private string $channel;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->plan = Schema::newId();
        DB::table('plans')->insert(['id' => $this->plan, 'name' => 'Pro', 'price' => 49.9, 'currency' => 'BRL', 'billing_period' => 'monthly', 'max_users' => 10, 'max_tickets' => 1000, 'features' => json_encode([]), 'is_active' => true]);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'subscription_status' => 'active',
            'plan_id' => $this->plan, 'expiry_date' => now()->utc()->addDays(10)->format('Y-m-d H:i:s.u'), 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = $this->user('adm@teste.dev', 'tenant_admin');
        $this->agent = $this->user('ag@teste.dev', 'agent');
        $this->channel = Schema::newId();
        DB::table('channels')->insert(['id' => $this->channel, 'tenant_id' => $this->tenant, 'name' => 'WhatsApp', 'type' => 'zapi', 'status' => 'active', 'config' => json_encode(['instance_id' => 'I', 'token' => 'T'])]);
    }

    private function user(string $email, string $role): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => ucfirst(strtok($email, '@'))]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return $id;
    }

    private function expire(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['expiry_date' => now()->utc()->subDay()->format('Y-m-d H:i:s.u')]);
    }

    private function selectTickets()
    {
        return $this->postJson('/api/data', ['table' => 'tickets', 'op' => 'select', 'select' => 'id']);
    }

    public function test_rotina_gera_fatura_antes_e_bloqueia_sem_desligar_canais(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['expiry_date' => now()->utc()->addDays(3)->format('Y-m-d H:i:s.u')]);
        $this->artisan('billing:check')->assertSuccessful();
        $inv = DB::table('invoices')->where('tenant_id', $this->tenant)->first();
        $this->assertNotNull($inv, 'fatura de renovação gerada 5 dias antes');
        $this->assertSame('pending', $inv->status);
        $this->assertSame('active', DB::table('tenants')->where('id', $this->tenant)->value('subscription_status'));

        $this->expire();
        DB::table('invoices')->where('id', $inv->id)->update(['due_date' => now()->utc()->subDay()->format('Y-m-d H:i:s.u')]);
        $this->artisan('billing:check')->assertSuccessful();
        $t = DB::table('tenants')->where('id', $this->tenant)->first();
        $this->assertSame('expired', $t->subscription_status);
        $this->assertTrue((bool) $t->is_active);
        $this->assertSame('overdue', DB::table('invoices')->where('id', $inv->id)->value('status'));
        $this->assertSame(1, DB::table('invoices')->where('tenant_id', $this->tenant)->count(), 'não duplica a fatura');
        $this->assertSame('active', DB::table('channels')->where('id', $this->channel)->value('status'), 'canal continua conectado');
    }

    public function test_admin_e_funcionario_bloqueados_so_admin_paga(): void
    {
        $this->actingAs(User::find($this->agent));
        $this->selectTickets()->assertOk();

        $this->expire();
        $this->selectTickets()->assertStatus(402)->assertJsonPath('error.code', 'payment_required');
        $this->postJson('/api/functions/dashboard-stats', [])->assertStatus(402);
        $this->getJson('/api/realtime?since=0&tables=tickets')->assertStatus(402);
        $status = $this->postJson('/api/functions/billing-status', [])->assertOk()->json();
        $this->assertTrue($status['blocked']);
        $this->assertFalse($status['is_admin']);
        $this->assertContains('Adm', $status['admins']);
        $this->assertSame(0, DB::table('invoices')->count(), 'funcionário não gera fatura');
        $this->postJson('/api/functions/init-checkout', ['invoice_id' => Schema::newId()])->assertStatus(402);

        $this->actingAs(User::find($this->admin));
        $this->selectTickets()->assertStatus(402);
        $this->postJson('/api/data', ['table' => 'tickets', 'op' => 'insert', 'values' => ['tenant_id' => $this->tenant, 'channel' => 'zapi']])->assertStatus(402);
        $status = $this->postJson('/api/functions/billing-status', [])->assertOk()->json();
        $this->assertTrue($status['is_admin']);
        $this->assertCount(1, $status['invoices'], 'fatura de renovação criada para o admin pagar');
        $this->assertSame('Renovação - Pro', $status['invoices'][0]['description']);
        $this->postJson('/api/data', ['table' => 'invoices', 'op' => 'select', 'select' => '*'])->assertOk();
        $this->postJson('/api/functions/payment-gateways', ['action' => 'list'])->assertOk();

        // Comprovante manual enviado e aprovado pelo Super Admin: acesso volta para todos
        $invoice = $status['invoices'][0]['id'];
        $this->postJson('/api/functions/manual-payment-webhook', ['invoice_id' => $invoice, 'proof_file_url' => 'https://exemplo.com/c.pdf'])->assertOk();
        $this->assertTrue($this->postJson('/api/functions/billing-status', [])->json('invoices.0.in_review'));

        $this->actingAs(User::find($this->root));
        $this->selectTickets()->assertOk();
        $this->postJson('/api/functions/process-invoice-payment', ['invoiceId' => $invoice, 'gateway' => 'manual'])->assertOk();

        $t = DB::table('tenants')->where('id', $this->tenant)->first();
        $this->assertSame('active', $t->subscription_status);
        $this->assertGreaterThan(now()->utc()->addDays(25)->timestamp, strtotime($t->expiry_date.' UTC'));
        $this->actingAs(User::find($this->agent));
        $this->selectTickets()->assertOk();
        $this->assertFalse($this->postJson('/api/functions/billing-status', [])->json('blocked'));
    }

    public function test_webhook_do_canal_continua_recebendo(): void
    {
        $this->expire();
        DB::table('tenants')->where('id', $this->tenant)->update(['subscription_status' => 'expired']);
        \Illuminate\Support\Facades\Http::fake(['*' => \Illuminate\Support\Facades\Http::response([])]);
        $ch = \App\Data\Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Z', 'type' => 'zapi', 'status' => 'active', 'config' => ['instance_id' => 'INST', 'token' => 'TOK']]);
        $url = parse_url(\App\Services\Channels\ChannelWebhooks::url(\App\Data\Store::system()->find('channels', $ch['id'])), PHP_URL_PATH);
        $this->postJson($url, [
            'type' => 'ReceivedCallback', 'instanceId' => 'INST', 'messageId' => 'M1', 'phone' => '5511999990000', 'fromMe' => false, 'momment' => 1730000000000,
            'chatName' => 'Ana', 'senderName' => 'Ana', 'isGroup' => false, 'text' => ['message' => 'Oi'],
        ])->assertOk();
        $this->assertSame(1, DB::table('messages')->where('content', 'Oi')->count());
    }

    public function test_empresa_sem_plano_escolhe_plano_e_tolerancia(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['plan_id' => null, 'subscription_status' => 'trial']);
        $this->expire();
        $this->actingAs(User::find($this->admin));
        $status = $this->postJson('/api/functions/billing-status', [])->assertOk()->json();
        $this->assertSame([], $status['invoices']);
        $this->assertSame($this->plan, $status['plans'][0]->id ?? $status['plans'][0]['id']);
        $status = $this->postJson('/api/functions/billing-status', ['action' => 'choose-plan', 'plan_id' => $this->plan])->assertOk()->json();
        $this->assertCount(1, $status['invoices']);

        // Tolerância de 3 dias: vencida há 1 dia ainda usa normalmente
        \App\Support\Settings::save(['grace_days' => 3]);
        $this->selectTickets()->assertOk();
    }

    public function test_comprovante_privado(): void
    {
        \Illuminate\Support\Facades\Storage::fake('public');
        $this->expire();
        $this->actingAs(User::find($this->admin));
        $file = \Illuminate\Http\UploadedFile::fake()->create('c.pdf', 10, 'application/pdf');
        $this->post("/api/storage/payment-proofs/upload", ['file' => $file, 'path' => $this->tenant.'/c.pdf'], ['Accept' => 'application/json'])->assertOk();
        $this->actingAs(User::find($this->agent));
        $this->post("/api/storage/payment-proofs/upload", ['file' => $file, 'path' => $this->tenant.'/d.pdf'], ['Accept' => 'application/json'])->assertStatus(402);
    }
}
