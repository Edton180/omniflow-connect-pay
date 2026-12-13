<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Users;

use App\Data\Schema;
use App\Models\User;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Troca de e-mail e senha de um usuário pelo administrador (tela Editar Usuário). */
class UserLoginChangeTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    private string $admin;

    private string $agent;

    private string $outsider;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $tenant = $this->tenant('loja');
        $other = $this->tenant('outra');
        $this->admin = $this->user('adm@teste.dev', $tenant, 'tenant_admin');
        $this->agent = $this->user('agente@teste.dev', $tenant, 'agent');
        $this->outsider = $this->user('fora@teste.dev', $other, 'agent');
    }

    private function tenant(string $slug): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => $slug, 'slug' => $slug, 'is_active' => true, 'max_users' => 50, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $email, string $tenant, string $role): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $email]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

        return $id;
    }

    public function test_admin_changes_email_and_password_of_own_tenant_user(): void
    {
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/create-user', ['action' => 'update_email', 'userId' => $this->agent, 'email' => 'Novo@Teste.dev'])
            ->assertOk()->assertJsonPath('success', true);
        $this->postJson('/api/functions/create-user', ['action' => 'update_password', 'userId' => $this->agent, 'password' => 'outrasenha99'])
            ->assertOk()->assertJsonPath('success', true);

        $user = User::find($this->agent);
        $this->assertSame('novo@teste.dev', $user->email);
        $this->assertTrue(Hash::check('outrasenha99', $user->password));
    }

    public function test_email_already_in_use_is_refused(): void
    {
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/create-user', ['action' => 'update_email', 'userId' => $this->agent, 'email' => 'adm@teste.dev'])
            ->assertJsonPath('success', false);
        $this->assertSame('agente@teste.dev', User::find($this->agent)->email);
    }

    public function test_admin_cannot_change_users_of_other_tenant_or_super_admin(): void
    {
        $this->actingAs(User::find($this->admin));
        $this->postJson('/api/functions/create-user', ['action' => 'update_password', 'userId' => $this->outsider, 'password' => 'outrasenha99'])
            ->assertStatus(403);
        $this->postJson('/api/functions/create-user', ['action' => 'update_password', 'userId' => $this->root, 'password' => 'outrasenha99'])
            ->assertStatus(403);
        $this->assertTrue(Hash::check('senha12345', User::find($this->outsider)->password));
        $this->assertTrue(Hash::check('segredo123', User::find($this->root)->password));
    }

    public function test_agent_cannot_change_logins(): void
    {
        $this->actingAs(User::find($this->agent));
        $this->postJson('/api/functions/create-user', ['action' => 'update_email', 'userId' => $this->admin, 'email' => 'tomada@teste.dev'])
            ->assertStatus(403);
        $this->assertSame('adm@teste.dev', User::find($this->admin)->email);
    }

    public function test_super_admin_can_change_any_user(): void
    {
        $this->actingAs(User::find($this->root));
        $this->postJson('/api/functions/create-user', ['action' => 'update_password', 'userId' => $this->outsider, 'password' => 'outrasenha99'])
            ->assertOk();
        $this->assertTrue(Hash::check('outrasenha99', User::find($this->outsider)->password));
    }
}
