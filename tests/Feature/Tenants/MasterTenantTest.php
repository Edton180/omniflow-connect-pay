<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tenants;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Models\User;
use App\Support\MasterTenant;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Empresa do dono do sistema sem limites e suporte discreto do super admin nas outras empresas. */
class MasterTenantTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    private string $master;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = SuperAdmin::create('dono@teste.dev', 'senha12345', 'Dono');
        $this->master = MasterTenant::id();
    }

    private function user(string $email, string $tenant, string $role = 'agent'): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $email]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

        return $id;
    }

    public function test_empresa_master_nasce_sem_limite_nem_vencimento(): void
    {
        $t = DB::table('tenants')->where('id', $this->master)->first();
        $this->assertNull($t->max_users);
        $this->assertNull($t->max_tickets);
        $this->assertNull($t->expiry_date);
    }

    public function test_limites_do_plano_nao_valem_para_a_empresa_master(): void
    {
        $plan = Schema::newId();
        DB::table('plans')->insert(['id' => $plan, 'name' => 'Pequeno', 'price' => 1, 'currency' => 'BRL', 'billing_period' => 'monthly', 'max_users' => 1, 'max_tickets' => 1, 'features' => json_encode(['num_connections' => 1]), 'is_active' => true]);
        DB::table('tenants')->where('id', $this->master)->update(['plan_id' => $plan, 'max_users' => 1, 'max_tickets' => 1]);
        $agent = $this->user('agente@teste.dev', $this->master);

        // atendente da empresa master (não é super admin) abre quantos atendimentos e canais quiser
        $viewer = new Viewer;
        $viewer->id = $agent;
        $viewer->tenantIds = [$this->master];
        $viewer->adminTenantIds = [$this->master];
        $db = Store::as($viewer);
        $db->insert('channels', ['tenant_id' => $this->master, 'name' => 'Um', 'type' => 'telegram', 'status' => 'inactive', 'config' => []]);
        $db->insert('channels', ['tenant_id' => $this->master, 'name' => 'Dois', 'type' => 'telegram', 'status' => 'inactive', 'config' => []]);
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->master, 'name' => 'Ana', 'phone' => '5511999990000']);
        foreach (range(1, 3) as $i) {
            $db->insert('tickets', ['tenant_id' => $this->master, 'contact_id' => $contact['id'], 'status' => 'open', 'channel' => 'webchat']);
        }
        $this->assertSame(3, DB::table('tickets')->where('tenant_id', $this->master)->count());

        // e o dono cria usuários sem barrar no limite
        $this->actingAs(User::find($this->root));
        $this->postJson('/api/functions/create-user', ['email' => 'b@teste.dev', 'password' => 'senha12345', 'full_name' => 'B', 'tenant_id' => $this->master, 'role' => 'agent'])->assertOk();
        $this->postJson('/api/functions/create-user', ['email' => 'c@teste.dev', 'password' => 'senha12345', 'full_name' => 'C', 'tenant_id' => $this->master, 'role' => 'agent'])->assertOk();
    }

    public function test_super_admin_responde_em_outra_empresa_sem_assumir(): void
    {
        $loja = Schema::newId();
        DB::table('tenants')->insert(['id' => $loja, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $contact = Store::system()->insert('contacts', ['tenant_id' => $loja, 'name' => 'Ana', 'phone' => '5511999990001']);
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $loja, 'contact_id' => $contact['id'], 'status' => 'open', 'channel' => 'webchat']);

        $viewer = new Viewer($this->root);
        $viewer->isSuperAdmin = true;
        Store::as($viewer)->insert('messages', ['ticket_id' => $ticket['id'], 'sender_id' => $this->root, 'content' => 'Oi', 'is_from_contact' => false, 'status' => 'sent']);
        $this->assertNull(DB::table('tickets')->where('id', $ticket['id'])->value('assigned_to'));

        // atendente da própria empresa continua assumindo ao responder
        $agent = $this->user('ana@loja.dev', $loja);
        Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'sender_id' => $agent, 'content' => 'Olá', 'is_from_contact' => false, 'status' => 'sent']);
        $this->assertSame($agent, DB::table('tickets')->where('id', $ticket['id'])->value('assigned_to'));
    }

    public function test_responder_atendimento_espiado_aceita_e_sai_de_pendente(): void
    {
        $loja = Schema::newId();
        DB::table('tenants')->insert(['id' => $loja, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $contact = Store::system()->insert('contacts', ['tenant_id' => $loja, 'name' => 'Ana', 'phone' => '5511999990002']);
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $loja, 'contact_id' => $contact['id'], 'status' => 'pending', 'channel' => 'webchat']);

        // nota interna de quem espia não aceita
        $agent = $this->user('bia@loja.dev', $loja);
        Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'sender_id' => $agent, 'content' => 'nota', 'is_from_contact' => false, 'is_private' => true, 'status' => 'sent']);
        $this->assertSame('pending', DB::table('tickets')->where('id', $ticket['id'])->value('status'));

        Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'sender_id' => $agent, 'content' => 'Olá', 'is_from_contact' => false, 'status' => 'sent']);
        $row = DB::table('tickets')->where('id', $ticket['id'])->first();
        $this->assertSame($agent, $row->assigned_to);
        $this->assertSame('open', $row->status);
    }

    public function test_limite_de_canais_da_empresa_vale_antes_do_plano(): void
    {
        $loja = Schema::newId();
        $plan = Schema::newId();
        DB::table('plans')->insert(['id' => $plan, 'name' => 'P', 'price' => 1, 'currency' => 'BRL', 'billing_period' => 'monthly', 'features' => json_encode(['num_connections' => 5]), 'is_active' => true]);
        DB::table('tenants')->insert(['id' => $loja, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'plan_id' => $plan, 'max_connections' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $admin = $this->user('adm@loja.dev', $loja, 'tenant_admin');
        $viewer = new Viewer;
        $viewer->id = $admin;
        $viewer->tenantIds = [$loja];
        $viewer->adminTenantIds = [$loja];
        $db = Store::as($viewer);
        $db->insert('channels', ['tenant_id' => $loja, 'name' => 'Um', 'type' => 'telegram', 'status' => 'inactive', 'config' => []]);
        $this->expectExceptionMessage('Limite de 1 canais');
        $db->insert('channels', ['tenant_id' => $loja, 'name' => 'Dois', 'type' => 'telegram', 'status' => 'inactive', 'config' => []]);
    }
}
