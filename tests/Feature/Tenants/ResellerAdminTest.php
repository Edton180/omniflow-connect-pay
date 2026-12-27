<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tenants;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\PartnerClientsFunction;
use App\Functions\ResellerAdmin;
use App\Services\Payments\PartnerWallet;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Super admin › Revenda: ficha, regras por revendedor, suspensão, mover clientes e anotações. */
class ResellerAdminTest extends TestCase
{
    use RefreshDatabase;

    private string $partner;

    private string $other;

    private string $partnerAdmin;

    private string $root;

    protected function setUp(): void
    {
        parent::setUp();
        $this->partner = $this->tenant('Agência Alfa', ['is_partner' => true, 'partner_fee_percent' => 10]);
        $this->other = $this->tenant('Loja Beta', ['is_partner' => true, 'partner_max_clients' => 1]);
        $this->partnerAdmin = $this->user('dono@alfa.test', $this->partner);
        $this->root = $this->user('root@sistema.test', $this->tenant('Master'), 'super_admin');
    }

    private function tenant(string $name, array $extra = []): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert($extra + ['id' => $id, 'name' => $name, 'slug' => Schema::newId(), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $email, string $tenant, string $role = 'tenant_admin'): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role, 'created_at' => now()]);

        return $id;
    }

    private function invoke(string $class, string $name, array $body, string $userId): array
    {
        $req = HttpRequest::create('/', 'POST', $body);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', $name);
        $req->setRouteResolver(fn () => $route);

        return app($class)->handle($req, new Viewer($userId));
    }

    private function admin(array $body): array
    {
        return $this->invoke(ResellerAdmin::class, 'reseller-admin', $body, $this->root);
    }

    private function partnerFn(array $body): array
    {
        return $this->invoke(PartnerClientsFunction::class, 'partner-clients', $body + ['tenant_id' => $this->partner], $this->partnerAdmin);
    }

    public function test_so_o_super_admin_usa(): void
    {
        $this->expectException(FunctionException::class);
        $this->invoke(ResellerAdmin::class, 'reseller-admin', ['action' => 'overview'], $this->partnerAdmin);
    }

    public function test_ficha_mostra_clientes_faturamento_e_vencidas(): void
    {
        $plan = $this->partnerFn(['action' => 'save_plan', 'name' => 'Anual', 'price' => 1200, 'billing_period' => 'yearly'])['id'];
        $client = $this->tenant('Pizzaria', ['parent_tenant_id' => $this->partner, 'plan_id' => $plan, 'subscription_status' => 'active']);
        DB::table('invoices')->insert(['id' => Schema::newId(), 'tenant_id' => $client, 'amount' => 1200, 'status' => 'pending', 'due_date' => now()->subDays(2), 'billed_by_tenant_id' => $this->partner, 'created_at' => now(), 'updated_at' => now()]);

        $o = $this->admin(['action' => 'overview'])['partners']->{$this->partner};
        $this->assertSame(1, $o['clients']);
        $this->assertEquals(100.0, $o['mrr']);
        $this->assertSame(1, $o['overdue']);
        $this->assertSame('dono@alfa.test', $o['admin_email']);

        $d = $this->admin(['action' => 'detail', 'partner_id' => $this->partner]);
        $this->assertSame('Anual', $d['clients'][0]['plan_name']);
        $this->assertCount(12, $d['months']);
    }

    public function test_regras_por_revendedor_e_modulos_liberados(): void
    {
        // Sem liberação, o SST não entra no plano do parceiro
        $plan = $this->partnerFn(['action' => 'save_plan', 'name' => 'Completo', 'price' => 99, 'billing_period' => 'monthly', 'modules' => ['crm' => true, 'sst' => true]])['id'];
        $this->assertFalse(json_decode(DB::table('plans')->where('id', $plan)->value('features'), true)['modules']['sst']);

        $this->admin(['action' => 'save', 'partner_id' => $this->partner, 'allowed_modules' => ['sst'], 'grace_days' => 3, 'low_balance' => 200]);
        $this->partnerFn(['action' => 'save_plan', 'id' => $plan, 'name' => 'Completo', 'price' => 99, 'billing_period' => 'monthly', 'modules' => ['crm' => true, 'sst' => true]]);
        $this->assertTrue(json_decode(DB::table('plans')->where('id', $plan)->value('features'), true)['modules']['sst']);
        $this->assertSame([['key' => 'sst', 'label' => 'Segurança do Trabalho']], $this->partnerFn(['action' => 'plans'])['optional_modules']);

        $p = DB::table('tenants')->where('id', $this->partner)->first();
        $this->assertSame(3, PartnerWallet::graceDays($p));
        $this->assertEquals(200.0, PartnerWallet::lowBalance($p));

        // Retirar a liberação tira o módulo dos planos
        $this->admin(['action' => 'save', 'partner_id' => $this->partner, 'allowed_modules' => []]);
        $this->assertFalse(json_decode(DB::table('plans')->where('id', $plan)->value('features'), true)['modules']['sst']);

        $this->expectException(FunctionException::class);
        $this->admin(['action' => 'save', 'partner_id' => $this->partner, 'fee_percent' => 150]);
    }

    public function test_prazo_da_carteira_por_revendedor(): void
    {
        DB::table('tenants')->where('id', $this->partner)->update(['partner_grace_days' => 2, 'partner_wallet_balance' => 0, 'partner_wallet_empty_since' => now()->subDays(3)]);
        $client = $this->tenant('Pizzaria', ['parent_tenant_id' => $this->partner, 'subscription_status' => 'active']);

        $this->assertSame(1, PartnerWallet::enforce());
        $this->assertSame('suspended', DB::table('tenants')->where('id', $client)->value('subscription_status'));
    }

    public function test_suspender_revenda_bloqueia_alteracoes_e_reativar_devolve_os_clientes(): void
    {
        $trial = $this->tenant('Pizzaria', ['parent_tenant_id' => $this->partner, 'subscription_status' => 'trial']);

        $this->admin(['action' => 'suspend', 'partner_id' => $this->partner, 'suspend_clients' => true]);
        $this->assertSame('suspended', DB::table('tenants')->where('id', $trial)->value('subscription_status'));
        $this->partnerFn(['action' => 'list']); // consultar continua liberado
        try {
            $this->partnerFn(['action' => 'set_active', 'client_id' => $trial, 'is_active' => true]);
            $this->fail('Revenda suspensa não deveria alterar clientes.');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('suspensa', $e->getMessage());
        }

        $this->admin(['action' => 'reactivate', 'partner_id' => $this->partner]);
        $this->assertSame('trial', DB::table('tenants')->where('id', $trial)->value('subscription_status'));
        $this->assertNull(DB::table('tenants')->where('id', $this->partner)->value('partner_suspended_at'));
        $this->assertTrue(DB::table('audit_logs')->where('action', 'reseller.suspended')->exists());
    }

    public function test_mover_cliente_entre_revendedores_e_para_a_plataforma(): void
    {
        $plan = $this->partnerFn(['action' => 'save_plan', 'name' => 'Básico', 'price' => 50, 'billing_period' => 'monthly'])['id'];
        $client = $this->tenant('Pizzaria', ['parent_tenant_id' => $this->partner, 'plan_id' => $plan, 'subscription_status' => 'active']);
        $open = Schema::newId();
        DB::table('invoices')->insert(['id' => $open, 'tenant_id' => $client, 'amount' => 50, 'status' => 'pending', 'due_date' => now()->addDay(), 'billed_by_tenant_id' => $this->partner, 'created_at' => now(), 'updated_at' => now()]);

        $res = $this->admin(['action' => 'move_client', 'client_id' => $client, 'to_partner_id' => $this->other]);
        $this->assertSame(1, $res['cancelled_invoices']);
        $row = DB::table('tenants')->where('id', $client)->first();
        $this->assertSame($this->other, $row->parent_tenant_id);
        $this->assertNull($row->plan_id);
        $this->assertSame('cancelled', DB::table('invoices')->where('id', $open)->value('status'));

        // Limite do destino é respeitado
        $direct = $this->tenant('Padaria');
        try {
            $this->admin(['action' => 'move_client', 'client_id' => $direct, 'to_partner_id' => $this->other]);
            $this->fail('Deveria respeitar o limite.');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('limite', $e->getMessage());
        }

        $this->admin(['action' => 'move_client', 'client_id' => $client, 'to_partner_id' => null]);
        $this->assertNull(DB::table('tenants')->where('id', $client)->value('parent_tenant_id'));
    }

    public function test_ganhos_mes_a_mes_por_revendedor(): void
    {
        DB::table('partner_wallet_entries')->insert(['id' => Schema::newId(), 'tenant_id' => $this->partner, 'kind' => 'fee', 'amount' => -15, 'balance_after' => 85, 'created_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
        DB::table('partner_wallet_entries')->insert(['id' => Schema::newId(), 'tenant_id' => $this->partner, 'kind' => 'fee', 'amount' => -5, 'balance_after' => 80, 'created_at' => now()->utc()->subMonthsNoOverflow(2)->format('Y-m-d H:i:s.u')]);

        $res = $this->admin(['action' => 'overview']);
        $months = $res['by_month']->{$this->partner};
        $this->assertCount(12, $months);
        $this->assertEquals(15.0, $months[now()->utc()->format('Y-m')]);
        $this->assertEquals(5.0, $months[now()->utc()->subMonthsNoOverflow(2)->format('Y-m')]);
        $this->assertEquals(20.0, array_sum($res['months']));
    }

    public function test_anotacoes_internas(): void
    {
        $id = $this->admin(['action' => 'add_note', 'partner_id' => $this->partner, 'body' => 'Contrato renovado até 2027.'])['id'];
        $this->assertSame('Contrato renovado até 2027.', $this->admin(['action' => 'detail', 'partner_id' => $this->partner])['notes'][0]->body);

        $this->admin(['action' => 'delete_note', 'note_id' => $id]);
        $this->assertSame([], $this->admin(['action' => 'detail', 'partner_id' => $this->partner])['notes']);
    }
}
