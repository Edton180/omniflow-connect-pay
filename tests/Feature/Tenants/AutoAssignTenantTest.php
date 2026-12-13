<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tenants;

use App\Data\Schema;
use App\Models\User;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Empresa criada pelo assistente inicial começa em período de teste, com vencimento. */
class AutoAssignTenantTest extends TestCase
{
    use RefreshDatabase;

    public function test_wizard_tenant_starts_in_trial_with_expiry(): void
    {
        SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Novo', 'email' => 'novo@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => null, 'full_name' => 'Novo']);

        $this->actingAs(User::find($id));
        $tenantId = $this->postJson('/api/rpc/auto_assign_tenant', ['_company_name' => 'Padaria'])->assertOk()->json('data');

        $tenant = DB::table('tenants')->where('id', $tenantId)->first();
        $this->assertSame('Padaria', $tenant->name);
        $this->assertSame('trial', $tenant->subscription_status);
        $this->assertNotNull($tenant->expiry_date);
        $this->assertTrue(now()->addDays(6)->lt($tenant->expiry_date));

        // Chamar de novo devolve a mesma empresa
        $this->assertSame($tenantId, $this->postJson('/api/rpc/auto_assign_tenant', [])->json('data'));
    }
}
