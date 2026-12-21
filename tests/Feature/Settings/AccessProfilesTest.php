<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Settings;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Perfis de acesso: o administrador cria e atribui; o atendente lê, mas não troca o próprio perfil. */
class AccessProfilesTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $name, string $role): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function data(User $u, array $body)
    {
        return $this->actingAs($u)->postJson('/api/data', $body);
    }

    public function test_admin_cria_e_atribui_atendente_nao_troca_o_proprio(): void
    {
        $admin = $this->user('Chefe', 'tenant_admin');
        $agent = $this->user('Ana', 'agent');

        $id = $this->data($admin, ['table' => 'access_profiles', 'op' => 'insert', 'values' => ['tenant_id' => $this->tenant, 'name' => 'Vendas', 'modules' => ['tickets', 'crm']], 'select' => 'id'])
            ->assertOk()->json('data.0.id');
        $this->data($admin, ['table' => 'profiles', 'op' => 'update', 'values' => ['access_profile_id' => $id], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $agent->id]]])->assertOk();
        $this->assertSame($id, DB::table('profiles')->where('id', $agent->id)->value('access_profile_id'));

        // O atendente lê o perfil (o menu precisa dele), mas não cria perfil nem se livra do seu
        $row = $this->data($agent, ['table' => 'access_profiles', 'op' => 'select', 'select' => 'modules'])->assertOk()->json('data.0');
        $this->assertSame(['tickets', 'crm'], $row['modules']);
        $this->data($agent, ['table' => 'access_profiles', 'op' => 'insert', 'values' => ['tenant_id' => $this->tenant, 'name' => 'Tudo']])->assertStatus(403);
        $this->data($agent, ['table' => 'profiles', 'op' => 'update', 'values' => ['full_name' => 'Ana Souza', 'access_profile_id' => null], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $agent->id]]])->assertOk();
        $this->assertSame(['Ana Souza', $id], array_values((array) DB::table('profiles')->where('id', $agent->id)->first(['full_name', 'access_profile_id'])));
    }
}
