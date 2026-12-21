<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tickets;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** LGPD: com a opção ligada, o atendente vê telefone e e-mail do cliente mascarados; o administrador vê tudo. */
class ContactPrivacyTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $contact;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'hide_contact_data' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $this->contact, 'tenant_id' => $this->tenant, 'name' => 'Cliente', 'phone' => '5511987654321', 'email' => 'cliente@exemplo.com', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $name, string $role): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function read(User $u, string $table = 'contacts', string $select = 'id, phone, email'): array
    {
        return $this->actingAs($u)->postJson('/api/data', ['table' => $table, 'op' => 'select', 'select' => $select])->assertOk()->json('data.0');
    }

    public function test_atendente_ve_mascarado_e_admin_ve_tudo(): void
    {
        $agent = $this->user('Ana', 'agent');
        $this->assertSame(['id' => $this->contact, 'phone' => '•••••••••4321', 'email' => 'c•••@exemplo.com'], $this->read($agent));
        $this->assertSame('5511987654321', $this->read($this->user('Chefe', 'tenant_admin'))['phone']);

        // Também dentro do atendimento (contato embutido)
        DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $this->contact, 'channel' => 'webchat', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
        $this->assertSame('•••••••••4321', $this->read($agent, 'tickets', 'id, contact:contacts(phone)')['contact']['phone']);

        // Apelido na consulta não escapa da máscara, nem a cópia no lead do CRM
        $this->assertSame('•••••••••4321', $this->read($agent, 'contacts', 'id, raw:phone')['raw']);
        $col = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $col, 'tenant_id' => $this->tenant, 'name' => 'Novo', 'position' => 0]);
        DB::table('crm_leads')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'column_id' => $col, 'contact_id' => $this->contact, 'name' => 'Cliente', 'phone' => '5511987654321', 'email' => 'cliente@exemplo.com', 'created_at' => now(), 'updated_at' => now()]);
        $this->assertSame(['phone' => '•••••••••4321', 'email' => 'c•••@exemplo.com'], $this->read($agent, 'crm_leads', 'phone, email'));

        // A máscara não sobrescreve o valor real
        $this->actingAs($agent)->postJson('/api/data', [
            'table' => 'contacts', 'op' => 'update', 'values' => ['name' => 'Cliente Novo', 'phone' => '•••••••••4321'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $this->contact]],
        ])->assertOk();
        $this->assertSame(['Cliente Novo', '5511987654321'], array_values((array) DB::table('contacts')->where('id', $this->contact)->first(['name', 'phone'])));

        DB::table('tenants')->where('id', $this->tenant)->update(['hide_contact_data' => false]);
        $this->assertSame('5511987654321', $this->read($this->user('Bia', 'agent'))['phone']);
    }
}
