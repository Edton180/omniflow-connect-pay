<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Billing;

use App\Data\Schema;
use App\Models\User;
use App\Support\DefaultPlans;
use App\Support\Settings;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Planos de assinatura reais que o sistema traz: mensais e anuais, editáveis e excluíveis pelo super admin. */
class DefaultPlansTest extends TestCase
{
    use RefreshDatabase;

    private function deletePlan(string $userId, string $plan)
    {
        return $this->actingAs(User::find($userId))->postJson('/api/data', ['table' => 'plans', 'op' => 'delete', 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $plan]]]);
    }

    public function test_instalacao_traz_planos_mensais_e_anuais_sem_demonstracao(): void
    {
        $plans = DB::table('plans')->whereNull('tenant_id')->get();
        $this->assertCount(10, $plans);
        $this->assertSame(6, $plans->where('billing_period', 'monthly')->count());
        $this->assertSame(4, $plans->where('billing_period', 'yearly')->count());
        foreach ($plans as $p) {
            $this->assertArrayNotHasKey('demo', json_decode((string) $p->features, true));
        }
        // Personalizado: sob consulta, último na lista do site
        $this->assertTrue(json_decode((string) $plans->firstWhere('name', 'Personalizado')->features, true)['custom']);
        // Anual = 12 meses com 20% de desconto
        $this->assertEquals(147, $plans->firstWhere('name', 'Start Mensal')->price);
        $this->assertEquals(1410, $plans->firstWhere('name', 'Start Anual')->price);
        // Só o plano completo tem Segurança do Trabalho
        $this->assertSame(DB::table('plans')->where('name', 'Completo + Segurança do Trabalho Mensal')->value('id'), DefaultPlans::fullest());
        // Aparecem no site e no Criar conta
        $public = $this->postJson('/api/functions/public-plans')->assertOk()->assertJsonCount(10, 'plans')->json('plans');
        // Sob consulta (Personalizado e Revendedor parceiro) vão por último
        $this->assertEqualsCanonicalizing(['Personalizado', 'Revendedor parceiro'], array_column(array_slice($public, -2), 'name'));
        $this->assertTrue(end($public)['custom']);
        $this->assertFalse($public[0]['custom']);
    }

    public function test_plano_sob_consulta_nao_entra_pelo_criar_conta(): void
    {
        SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        Settings::save(['allow_signups' => true]);
        $custom = DB::table('plans')->where('name', 'Personalizado')->value('id');
        $this->postJson('/api/auth/signup', ['email' => 'nova@teste.dev', 'password' => 'senha12345', 'company_name' => 'Nova', 'plan_id' => $custom, 'accepted_terms' => true])->assertOk();
        $this->assertNull(DB::table('tenants')->where('name', 'Nova')->value('plan_id'));
        $this->assertSame(0, DefaultPlans::installCustom(), 'só entra uma vez');
    }

    public function test_empresa_no_plano_revendedor_vira_revendedora(): void
    {
        $root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $partner = DB::table('plans')->where('name', 'Revendedor parceiro')->value('id');
        $this->assertTrue(DefaultPlans::isPartnerPlan($partner));
        $this->assertFalse(DefaultPlans::isPartnerPlan(DB::table('plans')->where('name', 'Personalizado')->value('id')));

        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Agência', 'slug' => 'agencia', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs(User::find($root))->postJson('/api/data', ['table' => 'tenants', 'op' => 'update', 'values' => ['plan_id' => $partner],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $t]]])->assertOk();
        $this->assertTrue((bool) DB::table('tenants')->where('id', $t)->value('is_partner'));
        $this->assertSame(0, DefaultPlans::installPartner(), 'só entra uma vez');
    }

    public function test_plano_apagado_nao_volta_na_atualizacao(): void
    {
        DB::table('plans')->where('name', 'Start Mensal')->delete();
        $this->assertSame(0, DefaultPlans::install());
        $this->artisan('db:seed', ['--force' => true]);
        $this->assertFalse(DB::table('plans')->where('name', 'Start Mensal')->exists());
    }

    public function test_super_admin_edita_e_exclui_e_empresa_real_bloqueia(): void
    {
        $root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $plan = DB::table('plans')->where('name', 'Profissional Mensal')->value('id');

        $this->actingAs(User::find($root))->postJson('/api/data', ['table' => 'plans', 'op' => 'update', 'values' => ['price' => 319, 'is_active' => false],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $plan]]])->assertOk();
        $this->assertEquals(319, DB::table('plans')->where('id', $plan)->value('price'));

        // Empresa real no plano: não exclui e explica o que fazer
        $real = Schema::newId();
        DB::table('tenants')->insert(['id' => $real, 'name' => 'Cliente', 'slug' => 'cliente', 'is_active' => true, 'plan_id' => $plan, 'created_at' => now(), 'updated_at' => now()]);
        $this->deletePlan($root, $plan)->assertStatus(409);
        $this->assertTrue(DB::table('plans')->where('id', $plan)->exists());

        // Empresa de demonstração passa para outro plano; histórico antigo não prende
        DB::table('tenants')->where('id', $real)->update(['plan_id' => null]);
        $demo = Schema::newId();
        DB::table('tenants')->insert(['id' => $demo, 'name' => 'Demo', 'slug' => 'demo', 'is_active' => true, 'is_demo' => true, 'plan_id' => $plan, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('subscriptions')->insert(['id' => Schema::newId(), 'tenant_id' => $real, 'plan_id' => $plan, 'status' => 'canceled']);
        $this->deletePlan($root, $plan)->assertOk();
        $this->assertFalse(DB::table('plans')->where('id', $plan)->exists());
        $this->assertNotNull(DB::table('tenants')->where('id', $demo)->value('plan_id'));
    }
}
