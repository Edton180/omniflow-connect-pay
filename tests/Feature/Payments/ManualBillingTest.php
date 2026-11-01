<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Payments;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Models\User;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Fatura de plano, comprovante manual, aprovação/recusa e limites do plano na empresa. */
class ManualBillingTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $plan;

    private string $root;

    private string $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'subscription_status' => 'trial', 'max_users' => 50, 'created_at' => now(), 'updated_at' => now()]);
        $this->plan = Schema::newId();
        DB::table('plans')->insert(['id' => $this->plan, 'name' => 'Pro', 'price' => 49.9, 'currency' => 'BRL', 'billing_period' => 'monthly', 'max_users' => 3, 'max_tickets' => 2, 'features' => json_encode(['num_connections' => 1]), 'is_active' => true]);
        $this->admin = Schema::newId();
        DB::table('users')->insert(['id' => $this->admin, 'name' => 'Adm', 'email' => 'adm@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $this->admin, 'tenant_id' => $this->tenant, 'full_name' => 'Adm']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $this->admin, 'tenant_id' => $this->tenant, 'role' => 'tenant_admin']);
    }

    private function invoice(): string
    {
        $this->actingAs(User::find($this->root));

        return $this->postJson('/api/data', ['table' => 'invoices', 'op' => 'insert', 'select' => '*', 'single' => 'single', 'values' => [
            'tenant_id' => $this->tenant, 'amount' => 49.9, 'currency' => 'BRL', 'due_date' => now()->addDays(10)->toIso8601String(), 'status' => 'pending',
            'description' => 'Fatura Manual - Pro', 'metadata' => ['manual' => true, 'plan_id' => $this->plan, 'plan_name' => 'Pro', 'billing_period' => 'monthly'],
        ]])->assertOk()->json('data.id');
    }

    private function sendProof(string $invoice): void
    {
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/manual-payment-webhook', ['invoice_id' => $invoice, 'proof_file_url' => 'https://exemplo.com/comprovante.pdf'])->assertOk();
    }

    public function test_proof_approval_activates_plan_and_limits(): void
    {
        $invoice = $this->invoice();
        $this->sendProof($invoice);

        // a fila de comprovantes do Super Admin (mesma consulta da tela)
        $this->actingAs(User::find($this->root));
        $pending = $this->postJson('/api/data', ['table' => 'invoices', 'op' => 'select', 'select' => 'id',
            'filters' => [['column' => 'status', 'op' => 'in', 'value' => ['pending', 'overdue', 'pending_verification']], ['column' => 'proof_file_url', 'op' => 'is', 'value' => null, 'not' => true]]])->assertOk()->json('data');
        $this->assertContains($invoice, array_column($pending, 'id'));

        $this->postJson('/api/functions/process-invoice-payment', ['invoiceId' => $invoice, 'gateway' => 'manual'])->assertOk();
        $this->assertSame('paid', DB::table('invoices')->where('id', $invoice)->value('status'));
        $t = DB::table('tenants')->where('id', $this->tenant)->first();
        $this->assertSame('active', $t->subscription_status);
        $this->assertSame($this->plan, $t->plan_id);
        $this->assertSame(3, (int) $t->max_users);
        $this->assertSame(2, (int) $t->max_tickets);
        $sub = DB::table('subscriptions')->where('tenant_id', $this->tenant)->first();
        $this->assertSame('active', $sub->status);
        $this->assertSame($sub->id, DB::table('invoices')->where('id', $invoice)->value('subscription_id'));
        $this->assertGreaterThan(now()->addDays(25)->timestamp, strtotime($t->expiry_date.' UTC'));
    }

    public function test_rejected_proof_asks_for_a_new_one(): void
    {
        $invoice = $this->invoice();
        $this->sendProof($invoice);
        $this->actingAs(User::find($this->root));
        $this->postJson('/api/functions/process-invoice-payment', ['invoiceId' => $invoice, 'action' => 'reject', 'reason' => 'Ilegível'])->assertOk();
        $row = DB::table('invoices')->where('id', $invoice)->first();
        $this->assertSame('pending', $row->status);
        $this->assertNull($row->proof_file_url);
        $this->assertSame('Ilegível', json_decode($row->metadata, true)['proof_rejection_reason']);
        // a empresa não aprova o próprio comprovante
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/process-invoice-payment', ['invoiceId' => $invoice])->assertStatus(403);
    }

    public function test_plan_limits_for_channels_tickets_and_users(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['plan_id' => $this->plan, 'max_users' => 2, 'max_tickets' => 2]);
        $viewer = new Viewer;
        $viewer->id = $this->admin;
        $viewer->tenantIds = [$this->tenant];
        $viewer->adminTenantIds = [$this->tenant];
        $db = Store::as($viewer);

        $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Um', 'type' => 'telegram', 'status' => 'inactive', 'config' => []]);
        try {
            $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Dois', 'type' => 'telegram', 'status' => 'inactive', 'config' => []]);
            $this->fail('deveria barrar o 2º canal');
        } catch (DataException $e) {
            $this->assertStringContainsString('Limite de 1 canais', $e->getMessage());
        }

        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511999990000']);
        $t = fn () => ['tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'status' => 'open', 'channel' => 'webchat'];
        $db->insert('tickets', $t());
        $db->insert('tickets', $t());
        try {
            $db->insert('tickets', $t());
            $this->fail('deveria barrar o 3º atendimento manual');
        } catch (DataException $e) {
            $this->assertStringContainsString('Limite de 2 atendimentos', $e->getMessage());
        }
        // conversas que chegam pelos canais nunca são barradas
        Store::system()->insert('tickets', $t());

        // usuários: o 3º passa do limite de 2 (já existe o administrador)
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/create-user', ['email' => 'b@teste.dev', 'password' => 'senha12345', 'full_name' => 'B', 'tenant_id' => $this->tenant, 'role' => 'agent'])->assertOk();
        $this->postJson('/api/functions/create-user', ['email' => 'c@teste.dev', 'password' => 'senha12345', 'full_name' => 'C', 'tenant_id' => $this->tenant, 'role' => 'agent'])
            ->assertSee('Limite de 2 usu');
    }

    public function test_create_tenant_keeps_whatsapp_and_trial_expiry(): void
    {
        $this->actingAs(User::find($this->root));
        $this->postJson('/api/functions/create-tenant', ['name' => 'Nova', 'admin_name' => 'Dona', 'admin_email' => 'dona@teste.dev', 'admin_password' => 'senha12345',
            'whatsapp' => '+55 (11) 98888-0000', 'subscription_status' => 'trial'])->assertOk();
        $t = DB::table('tenants')->where('name', 'Nova')->first();
        $this->assertSame('5511988880000', $t->whatsapp);
        $this->assertEqualsWithDelta(now()->addDays(7)->timestamp, strtotime($t->expiry_date.' UTC'), 120);
        $this->postJson('/api/auth/logout');
        $this->postJson('/api/auth/login', ['email' => 'dona@teste.dev', 'password' => 'senha12345'])->assertOk();
    }
}
