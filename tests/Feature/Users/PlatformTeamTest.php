<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Users;

use App\Data\Schema;
use App\Models\User;
use App\Support\MasterTenant;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Equipe da Empresa Master: o super admin libera áreas da plataforma para cada pessoa. */
class PlatformTeamTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    private string $master;

    private string $loja;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->master = (string) MasterTenant::id();
        $this->loja = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->loja, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $email, string $role, string $tenant): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $email]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function ticket(string $tenant): void
    {
        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $tenant, 'name' => 'Cliente', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'contact_id' => $contact, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function team(array $body)
    {
        return $this->postJson('/api/functions/platform-team', $body);
    }

    private function data(array $req)
    {
        return $this->postJson('/api/data', $req);
    }

    public function test_super_admin_lists_and_sets_areas_of_master_staff(): void
    {
        $ana = $this->user('ana@teste.dev', 'agent', $this->master);
        $cliente = $this->user('cliente@teste.dev', 'agent', $this->loja);
        $this->actingAs(User::findOrFail($this->root));

        $list = $this->team(['action' => 'list'])->assertOk();
        $this->assertSame([$ana->id], array_column($list->json('members'), 'id'));
        $this->assertContains('suporte', array_column($list->json('areas'), 'key'));

        $this->team(['action' => 'set', 'user_id' => $ana->id, 'areas' => ['suporte', 'empresas']])->assertOk();
        $this->assertSame(['empresas', 'suporte'], DB::table('user_roles')->where('user_id', $ana->id)->where('role', 'like', 'platform_%')->orderBy('role')->pluck('role')->map(fn ($r) => substr($r, 9))->all());
        $this->assertDatabaseHas('audit_logs', ['action' => 'platform_team.areas_changed', 'entity_id' => $ana->id]);

        // Só quem é da Empresa Master; área desconhecida e super admin são recusados
        $this->team(['action' => 'set', 'user_id' => $cliente->id, 'areas' => ['suporte']])->assertStatus(422);
        $this->team(['action' => 'set', 'user_id' => $ana->id, 'areas' => ['servidor']])->assertStatus(422);
        $this->team(['action' => 'set', 'user_id' => $this->root, 'areas' => ['suporte']])->assertStatus(422);

        $this->team(['action' => 'set', 'user_id' => $ana->id, 'areas' => []])->assertOk();
        $this->assertSame(0, DB::table('user_roles')->where('user_id', $ana->id)->where('role', 'like', 'platform_%')->count());
    }

    public function test_only_super_admin_gives_platform_access(): void
    {
        $gerente = $this->user('gerente@teste.dev', 'tenant_admin', $this->master);
        $ana = $this->user('ana@teste.dev', 'agent', $this->master);
        $this->actingAs($gerente);

        $this->team(['action' => 'set', 'user_id' => $ana->id, 'areas' => ['suporte']])->assertStatus(403);
        // Nem pela API de dados: papel de plataforma e conta do super admin ficam com o dono
        $this->data(['table' => 'user_roles', 'op' => 'insert', 'values' => ['user_id' => $ana->id, 'tenant_id' => $this->master, 'role' => 'platform_suporte']])->assertStatus(403);
        $this->data(['table' => 'profiles', 'op' => 'update', 'values' => ['full_name' => 'Outro'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $this->root]]])->assertStatus(403);
        $this->assertSame(0, DB::table('user_roles')->where('role', 'like', 'platform_%')->count());

        // A equipe da empresa master continua sendo gerida normalmente
        $this->data(['table' => 'profiles', 'op' => 'update', 'values' => ['full_name' => 'Ana Lima'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $ana->id]]])->assertOk();
    }

    public function test_areas_open_only_their_part_of_the_platform(): void
    {
        $ana = $this->user('ana@teste.dev', 'agent', $this->master);
        $bia = $this->user('bia@teste.dev', 'agent', $this->master);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $ana->id, 'tenant_id' => $this->master, 'role' => 'platform_suporte']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $bia->id, 'tenant_id' => $this->master, 'role' => 'platform_empresas']);
        $this->ticket($this->loja);
        $cliente = $this->user('cliente@teste.dev', 'tenant_admin', $this->loja);

        // Suporte: vê os atendimentos de todas as empresas e entra como usuário delas, mas não no servidor
        $this->actingAs($ana);
        $this->assertCount(1, $this->data(['table' => 'tickets', 'op' => 'select', 'select' => 'id'])->assertOk()->json('data'));
        $this->postJson('/api/functions/system-settings', ['action' => 'get'])->assertStatus(403);
        $this->postJson('/api/functions/create-tenant', ['name' => 'X', 'admin_name' => 'X', 'admin_email' => 'x@teste.dev'])->assertStatus(403);
        $this->postJson('/api/auth/impersonate', ['user_id' => $bia->id])->assertStatus(403);
        $this->postJson('/api/auth/impersonate', ['user_id' => $this->root])->assertStatus(422);
        $this->postJson('/api/auth/impersonate', ['user_id' => $cliente->id])->assertOk()->assertJsonPath('user.email', 'cliente@teste.dev');
        $this->postJson('/api/auth/impersonate/stop')->assertOk()->assertJsonPath('user.email', 'ana@teste.dev');

        // Empresas: edita plano/limites das empresas, mas não vê atendimentos
        $this->actingAs($bia);
        $this->assertCount(0, $this->data(['table' => 'tickets', 'op' => 'select', 'select' => 'id'])->assertOk()->json('data'));
        $this->data(['table' => 'tenants', 'op' => 'update', 'values' => ['max_users' => 7],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $this->loja]]])->assertOk();
        $this->assertSame(7, (int) DB::table('tenants')->where('id', $this->loja)->value('max_users'));
        $this->data(['table' => 'tenants', 'op' => 'delete', 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $this->loja]]]);
        $this->assertTrue(DB::table('tenants')->where('id', $this->loja)->exists());
        $this->postJson('/api/functions/platform-team', ['action' => 'list'])->assertStatus(403);

        // A Empresa Master continua com quem a administra: a equipe não se promove nem cadastra gente nela
        $this->data(['table' => 'user_roles', 'op' => 'insert', 'values' => ['user_id' => $bia->id, 'tenant_id' => $this->master, 'role' => 'tenant_admin']])->assertStatus(403);
        $this->postJson('/api/functions/create-user', ['email' => 'novo@teste.dev', 'password' => 'senha12345', 'full_name' => 'Novo', 'tenant_id' => $this->master, 'role' => 'tenant_admin'])->assertStatus(403);
        $this->postJson('/api/functions/create-user', ['email' => 'novo@teste.dev', 'password' => 'senha12345', 'full_name' => 'Novo', 'tenant_id' => $this->loja, 'role' => 'agent'])->assertOk();
        $this->postJson('/api/functions/create-user', ['action' => 'update_password', 'userId' => $ana->id, 'password' => 'outrasenha1'])->assertStatus(403);
    }

    public function test_platform_role_outside_master_company_is_ignored(): void
    {
        $intruso = $this->user('intruso@teste.dev', 'tenant_admin', $this->loja);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $intruso->id, 'tenant_id' => $this->loja, 'role' => 'platform_suporte']);
        $outra = Schema::newId();
        DB::table('tenants')->insert(['id' => $outra, 'name' => 'Outra', 'slug' => 'outra', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->ticket($outra);
        $this->actingAs($intruso);

        $this->assertCount(0, $this->data(['table' => 'tickets', 'op' => 'select', 'select' => 'id'])->assertOk()->json('data'));
    }
}
