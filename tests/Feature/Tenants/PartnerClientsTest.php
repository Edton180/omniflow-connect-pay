<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tenants;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\PartnerClientsFunction;
use App\Support\Billing;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Revenda: a empresa parceira cria e administra as empresas-clientes. */
class PartnerClientsTest extends TestCase
{
    use RefreshDatabase;

    private string $partner;

    private string $partnerAdminId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->partner = $this->tenant('Agência Alfa', ['is_partner' => true, 'partner_max_clients' => 2, 'logo_url' => '/logo-alfa.png', 'primary_color' => '#112233']);
        $this->partnerAdminId = $this->user('dono@alfa.test', $this->partner);
        $this->user('root@sistema.test', $this->tenant('Master'), 'super_admin'); // já existe o administrador do sistema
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

    private function fn(array $body, ?Viewer $viewer = null): array
    {
        $req = HttpRequest::create('/', 'POST', $body + ['tenant_id' => $this->partner]);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', 'partner-clients');
        $req->setRouteResolver(fn () => $route);

        return app(PartnerClientsFunction::class)->handle($req, $viewer ?? new Viewer($this->partnerAdminId));
    }

    private function create(string $name, string $email): array
    {
        return $this->fn(['action' => 'create', 'name' => $name, 'admin_name' => 'Admin '.$name, 'admin_email' => $email, 'admin_password' => 'senha-forte-123']);
    }

    public function test_parceiro_cria_cliente_com_a_marca_dele_e_administra(): void
    {
        $res = $this->create('Pizzaria do Zé', 'ze@pizzaria.test');
        $client = DB::table('tenants')->where('id', $res['client']['id'])->first();

        $this->assertSame($this->partner, $client->parent_tenant_id);
        $this->assertSame('/logo-alfa.png', $client->logo_url);
        $this->assertSame('#112233', $client->primary_color);
        $this->assertFalse((bool) $client->is_partner);
        $clientAdmin = DB::table('users')->where('email', 'ze@pizzaria.test')->value('id');
        $this->assertTrue(DB::table('user_roles')->where('user_id', $clientAdmin)->where('tenant_id', $client->id)->where('role', 'tenant_admin')->exists());

        // O parceiro administra o cliente; o cliente não enxerga o parceiro
        $partnerViewer = new Viewer($this->partnerAdminId);
        $this->assertTrue($partnerViewer->isAdminOf($client->id));
        $clientViewer = new Viewer($clientAdmin);
        $this->assertFalse($clientViewer->canAccessTenant($this->partner));
        $this->assertFalse($clientViewer->isPartnerAdminOf($client->id));

        $list = $this->fn(['action' => 'list']);
        $this->assertSame(2, $list['partner']['max_clients']);
        $this->assertSame('ze@pizzaria.test', $list['clients'][0]['admin_email']);
        $this->assertSame(1, $list['clients'][0]['users']);
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'partner.client_created')->count());
    }

    public function test_limite_de_clientes_e_email_ja_usado(): void
    {
        $this->create('Cliente 1', 'c1@test.test');
        try {
            $this->create('Cliente 2', 'dono@alfa.test');
            $this->fail('e-mail de conta existente não pode ser usado');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('Já existe uma conta', $e->getMessage());
        }
        $this->create('Cliente 2', 'c2@test.test');
        $this->expectExceptionMessage('limite de 2 clientes');
        $this->create('Cliente 3', 'c3@test.test');
    }

    public function test_suspender_bloqueia_o_cliente_e_reativar_libera(): void
    {
        $id = $this->create('Loja', 'loja@test.test')['client']['id'];

        $this->fn(['action' => 'set_active', 'client_id' => $id, 'is_active' => false]);
        $this->assertTrue(Billing::blocked($id));
        $this->fn(['action' => 'set_active', 'client_id' => $id, 'is_active' => true]);
        $this->assertFalse(Billing::blocked($id));
    }

    public function test_aplicar_marca_atualiza_os_clientes(): void
    {
        $id = $this->create('Loja', 'loja@test.test')['client']['id'];
        DB::table('tenants')->where('id', $this->partner)->update(['logo_url' => '/logo-nova.png', 'slogan' => 'Atendimento que vende']);

        $this->assertSame(1, $this->fn(['action' => 'apply_brand'])['count']);
        $this->assertSame('/logo-nova.png', DB::table('tenants')->where('id', $id)->value('logo_url'));
        $this->assertSame('Atendimento que vende', DB::table('tenants')->where('id', $id)->value('slogan'));
    }

    public function test_quem_nao_e_parceiro_nao_usa_nem_se_promove(): void
    {
        $common = $this->tenant('Empresa comum');
        $commonAdmin = $this->user('admin@comum.test', $common);
        $viewer = new Viewer($commonAdmin);

        // O administrador comum não consegue se marcar como parceiro nem se pendurar num parceiro
        Store::as($viewer)->update('tenants', $common, ['is_partner' => true, 'partner_max_clients' => 999, 'parent_tenant_id' => $this->partner, 'name' => 'Empresa comum 2']);
        $row = DB::table('tenants')->where('id', $common)->first();
        $this->assertFalse((bool) $row->is_partner);
        $this->assertNull($row->parent_tenant_id);
        $this->assertSame('Empresa comum 2', $row->name);

        try {
            $this->fn(['action' => 'list', 'tenant_id' => $common], $viewer);
            $this->fail('empresa comum não usa a revenda');
        } catch (FunctionException $e) {
            $this->assertSame(403, $e->status);
        }

        // Outro parceiro não mexe nos clientes deste
        $id = $this->create('Loja', 'loja@test.test')['client']['id'];
        $other = $this->tenant('Agência Beta', ['is_partner' => true]);
        $otherAdmin = new Viewer($this->user('dono@beta.test', $other));
        $this->assertFalse($otherAdmin->canAccessTenant($id));
        $this->expectException(FunctionException::class);
        $this->fn(['action' => 'set_active', 'tenant_id' => $other, 'client_id' => $id, 'is_active' => false], $otherAdmin);
    }
}
