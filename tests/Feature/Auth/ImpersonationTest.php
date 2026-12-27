<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Auth;

use App\Data\Schema;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** "Entrar como": só o super admin assume o login de um usuário ou de uma empresa e volta depois. */
class ImpersonationTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $root;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $email, string $role, bool $active = true): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $role, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => $active, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $role]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return $id;
    }

    private function loginRoot(): void
    {
        $this->postJson('/api/auth/login', ['email' => 'root@teste.dev', 'password' => 'segredo123'])->assertOk();
    }

    public function test_super_admin_enters_as_user_and_comes_back(): void
    {
        $ana = $this->user('ana@teste.dev', 'agent');
        $this->loginRoot();

        $this->postJson('/api/auth/impersonate', ['user_id' => $ana])->assertOk()
            ->assertJsonPath('user.email', 'ana@teste.dev')
            ->assertJsonPath('user.impersonated_by.email', 'root@teste.dev');
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.email', 'ana@teste.dev');
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.impersonate_start', 'entity_id' => $ana, 'tenant_id' => null, 'user_id' => $this->root]);

        // Agora é a Ana: tela de super admin fica fechada e não dá para entrar em outra conta
        $this->postJson('/api/auth/impersonate', ['user_id' => $ana])->assertStatus(409);

        // Mexe no perfil dela; trocar a senha pede a senha do super admin
        $this->putJson('/api/auth/user', ['data' => ['full_name' => 'Ana Souza']])->assertOk()->assertJsonPath('user.user_metadata.full_name', 'Ana Souza');
        $this->putJson('/api/auth/user', ['password' => 'novasenha1', 'current_password' => 'senha12345'])->assertStatus(422);
        $this->putJson('/api/auth/user', ['password' => 'novasenha1', 'current_password' => 'segredo123'])->assertOk();
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.impersonated_by.email', 'root@teste.dev');

        $this->postJson('/api/auth/impersonate/stop')->assertOk()->assertJsonPath('user.email', 'root@teste.dev')->assertJsonPath('user.impersonated_by', null);
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.email', 'root@teste.dev');
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.impersonate_stop', 'entity_id' => $ana]);
        $this->postJson('/api/auth/impersonate/stop')->assertStatus(409);
    }

    public function test_enter_company_uses_its_admin(): void
    {
        $this->user('agente@teste.dev', 'agent');
        $this->user('dono@teste.dev', 'tenant_admin');
        $this->loginRoot();

        $this->postJson('/api/auth/impersonate', ['tenant_id' => $this->tenant])->assertOk()->assertJsonPath('user.email', 'dono@teste.dev');
    }

    public function test_company_without_users_and_inactive_user_are_refused(): void
    {
        $off = $this->user('off@teste.dev', 'agent', false);
        DB::table('user_roles')->where('user_id', $off)->delete();
        $this->loginRoot();

        $this->postJson('/api/auth/impersonate', ['user_id' => $off])->assertStatus(422);
        $this->postJson('/api/auth/impersonate', ['tenant_id' => $this->tenant])->assertStatus(404);
        $this->postJson('/api/auth/impersonate', ['user_id' => $this->root])->assertStatus(422);
    }

    public function test_only_super_admin_can_enter_as_someone(): void
    {
        $this->user('dono@teste.dev', 'tenant_admin');
        $ana = $this->user('ana@teste.dev', 'agent');
        $this->postJson('/api/auth/login', ['email' => 'dono@teste.dev', 'password' => 'senha12345'])->assertOk();

        $this->postJson('/api/auth/impersonate', ['user_id' => $ana])->assertStatus(403);
        $this->postJson('/api/auth/impersonate/stop')->assertStatus(409);
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.email', 'dono@teste.dev');
    }
}
