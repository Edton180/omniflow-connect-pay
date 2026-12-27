<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Data\Schema;
use App\Models\User;
use App\Services\DemoCompanies;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Empresas de demonstração: vêm na instalação nova e o super admin desliga (apaga) só elas. */
class DemoCompaniesTest extends TestCase
{
    use RefreshDatabase;

    private function realCompany(): array
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Cliente de verdade', 'slug' => 'cliente', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $user = Schema::newId();
        DB::table('users')->insert(['id' => $user, 'name' => 'Ana', 'email' => 'ana@cliente.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $user, 'tenant_id' => $tenant, 'full_name' => 'Ana']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $user, 'tenant_id' => $tenant, 'role' => 'tenant_admin']);
        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $tenant, 'name' => 'Cliente final', 'phone' => '5511999990000', 'created_at' => now(), 'updated_at' => now()]);
        $ticket = Schema::newId();
        DB::table('tickets')->insert(['id' => $ticket, 'tenant_id' => $tenant, 'contact_id' => $contact, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $ticket, 'contact_id' => $contact, 'content' => 'Oi', 'is_from_contact' => true, 'created_at' => now()]);

        return [$tenant, $ticket];
    }

    public function test_instalacao_nova_traz_a_demonstracao_uma_unica_vez(): void
    {
        $this->assertTrue(DemoCompanies::installOnFirstRun());
        $this->assertTrue(DemoCompanies::enabled());
        $demo = DemoCompanies::tenantIds();
        $this->assertCount(8, $demo);
        $this->assertGreaterThan(0, DB::table('tickets')->whereIn('tenant_id', $demo)->count());
        $this->assertGreaterThan(0, DB::table('sst_employees')->whereIn('tenant_id', $demo)->count());
        $this->assertTrue(DB::table('users')->where('email', 'dono@demo.omniflow')->exists());
        // Pessoas fictícias em todos os módulos: atendentes nas 4 empresas, médicos e funcionários na Segurança do Trabalho
        foreach ($demo as $t) {
            $this->assertGreaterThanOrEqual(2, DB::table('profiles')->where('tenant_id', $t)->count());
            $this->assertGreaterThan(0, DB::table('contacts')->where('tenant_id', $t)->count());
        }
        $this->assertGreaterThanOrEqual(3, DB::table('sst_professionals')->whereIn('tenant_id', $demo)->where('kind', 'medico')->count());
        $medica = DB::table('users')->where('email', 'medica@demo.omniflow')->value('id');
        $this->assertTrue(DB::table('sst_professionals')->where('name', 'Dra. Helena Prado')->where('user_id', $medica)->exists());
        $this->assertGreaterThanOrEqual(20, DB::table('sst_employees')->whereIn('tenant_id', $demo)->count());
        $this->assertGreaterThan(0, DB::table('sst_employees')->whereIn('tenant_id', $demo)->where('status', 'dismissed')->count());
        // Todas as empresas de demonstração têm a Segurança do Trabalho liberada e preenchida e dados nos outros módulos
        foreach ($demo as $t) {
            // Cada profissional de SST ativo tem login (aparece em Usuários), e a empresa tem supervisor e atendentes
            $this->assertSame(0, DB::table('sst_professionals')->where('tenant_id', $t)->where('is_active', true)->whereNull('user_id')->count());
            $this->assertGreaterThanOrEqual(10, DB::table('profiles')->where('tenant_id', $t)->count());
            $this->assertTrue((bool) DB::table('tenant_feature_overrides')->where('tenant_id', $t)->where('feature_key', 'sst')->value('enabled'));
            foreach (['sst_employees', 'sst_asos', 'tickets', 'crm_leads', 'products', 'tasks', 'appointments', 'stores', 'cash_registers', 'service_orders', 'pdv_permissions'] as $table) {
                $this->assertGreaterThan(0, DB::table($table)->where('tenant_id', $t)->count(), "{$table} vazia");
            }
        }
        // Revendas: duas revendedoras, cada uma com empresas clientes revendidas
        $this->assertSame(2, DB::table('tenants')->whereIn('id', $demo)->where('is_partner', true)->count());
        $this->assertSame(4, DB::table('tenants')->whereIn('id', $demo)->whereNotNull('parent_tenant_id')->count());
        // Sem planos de demonstração: as empresas demo usam os planos reais do sistema; as revendas têm os delas
        $this->assertSame(0, DB::table('plans')->where('features->demo', true)->count());
        $this->assertSame(10, DB::table('plans')->whereNull('tenant_id')->count());
        $this->assertSame(4, DB::table('plans')->whereIn('tenant_id', $demo)->count());
        $this->assertSame(0, DB::table('tenants')->whereIn('id', $demo)->whereNull('plan_id')->count());
        foreach (DemoCompanies::LOGINS as $login) {
            $this->assertTrue(DB::table('users')->where('email', $login['email'])->exists(), $login['email']);
        }

        // Desligada depois, uma atualização (db:seed de novo) não traz de volta
        DemoCompanies::remove();
        $this->assertSame(10, DB::table('plans')->whereNull('tenant_id')->count(), 'os planos reais ficam');
        $this->assertFalse(DemoCompanies::installOnFirstRun());
        $this->assertFalse(DemoCompanies::enabled());
    }

    public function test_sistema_ja_em_uso_nao_ganha_empresas_ficticias_na_atualizacao(): void
    {
        $this->realCompany();
        $this->assertFalse(DemoCompanies::installOnFirstRun());
        $this->assertFalse(DemoCompanies::enabled());
    }

    public function test_super_admin_desliga_e_liga_sem_tocar_nas_empresas_de_verdade(): void
    {
        $root = User::findOrFail(SuperAdmin::create('root@teste.dev', 'segredo123', 'Root'));
        [$tenant, $ticket] = $this->realCompany();
        DemoCompanies::install();

        $this->actingAs($root)->postJson('/api/functions/demo-companies', ['action' => 'get'])->assertOk()
            ->assertJsonPath('enabled', true)->assertJsonPath('companies.0.name', 'Bella Moda Atacado');

        $this->actingAs($root)->postJson('/api/functions/demo-companies', ['action' => 'disable'])->assertOk()->assertJsonPath('enabled', false);
        $this->assertSame(0, DB::table('tenants')->where('is_demo', true)->count());
        $this->assertSame(0, DB::table('users')->where('email', 'like', '%@demo.omniflow')->count());
        $this->assertSame(0, DB::table('messages')->whereNotIn('ticket_id', DB::table('tickets')->select('id'))->count());
        // A empresa de verdade e o super admin continuam inteiros
        $this->assertTrue(DB::table('tenants')->where('id', $tenant)->exists());
        $this->assertTrue(DB::table('tenants')->where('slug', 'master-admin')->exists());
        $this->assertSame(1, DB::table('messages')->where('ticket_id', $ticket)->count());
        $this->assertTrue(DB::table('users')->where('email', 'root@teste.dev')->exists());
        $this->assertTrue(DB::table('users')->where('email', 'ana@cliente.dev')->exists());

        $this->actingAs($root)->postJson('/api/functions/demo-companies', ['action' => 'enable'])->assertOk()->assertJsonPath('enabled', true);
        $this->assertCount(8, DemoCompanies::tenantIds());
    }

    public function test_so_o_super_admin_mexe_na_demonstracao(): void
    {
        DemoCompanies::install();
        $owner = User::where('email', 'dono@demo.omniflow')->firstOrFail();
        $this->actingAs($owner)->postJson('/api/functions/demo-companies', ['action' => 'disable'])->assertForbidden();
        $this->assertTrue(DemoCompanies::enabled());

        // O dono da empresa não tira a marca de demonstração da própria empresa
        $demo = DB::table('profiles')->where('id', $owner->id)->value('tenant_id');
        $this->actingAs($owner)->postJson('/api/data', ['table' => 'tenants', 'op' => 'update', 'select' => '*', 'values' => ['is_demo' => false],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $demo]]]);
        $this->assertTrue((bool) DB::table('tenants')->where('id', $demo)->value('is_demo'));
    }

    public function test_atualizacao_recria_a_demonstracao_com_dados_antigos(): void
    {
        DemoCompanies::installOnFirstRun();
        $old = DemoCompanies::tenantIds();
        // Ligada numa versão anterior: sem marca de versão
        DB::table('system_settings')->where('key', 'demo_companies_version')->delete();
        $this->assertFalse(DemoCompanies::installOnFirstRun());
        $new = DemoCompanies::tenantIds();
        $this->assertCount(8, $new);
        $this->assertSame([], array_intersect($old, $new));
        // Já atualizada: a próxima atualização não mexe
        $this->assertFalse(DemoCompanies::refreshIfOutdated());
        $this->assertSame($new, DemoCompanies::tenantIds());

        // Desligada: continua desligada
        DemoCompanies::remove();
        DB::table('system_settings')->where('key', 'demo_companies_version')->delete();
        DemoCompanies::installOnFirstRun();
        $this->assertFalse(DemoCompanies::enabled());
    }
}
