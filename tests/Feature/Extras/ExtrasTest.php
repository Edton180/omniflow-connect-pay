<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Extras;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\CompaniesFunction;
use App\Functions\CreateUser;
use App\Functions\FunctionException;
use App\Functions\StatusIncidents;
use App\Functions\SuggestionsFunction;
use App\Services\Seo\PublicSeo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Fase 10b: trocar de empresa, pessoa em mais de uma empresa, sugestões, página de status e gerador de link. */
class ExtrasTest extends TestCase
{
    use RefreshDatabase;

    private string $a;

    private string $b;

    private function tenant(string $name): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => $name, 'slug' => strtolower($name), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $email, string $tenant, string $role = 'agent'): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Ana', 'email' => $email, 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => 'Ana', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role, 'created_at' => now()]);

        return $id;
    }

    private function fn(string $class, array $input, Viewer $viewer): array
    {
        return app($class)->handle(Request::create('/', 'POST', $input), $viewer);
    }

    private function fails(callable $fn): string
    {
        try {
            $fn();
        } catch (FunctionException $e) {
            return $e->getMessage();
        }
        $this->fail('Esperava erro');
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->a = $this->tenant('Matriz');
        $this->b = $this->tenant('Filial');
    }

    public function test_pessoa_de_duas_empresas_troca_a_empresa_ativa(): void
    {
        $ana = $this->user('ana@x.test', $this->a);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $ana, 'tenant_id' => $this->b, 'role' => 'supervisor', 'created_at' => now()]);
        $outra = $this->tenant('Outra');

        $list = $this->fn(CompaniesFunction::class, ['action' => 'list'], new Viewer($ana));
        $this->assertCount(2, $list['companies']);
        $this->assertSame($this->a, $list['current']);

        $r = $this->fn(CompaniesFunction::class, ['action' => 'switch', 'tenantId' => $this->b], new Viewer($ana));
        $this->assertSame($this->b, $r['current']);
        $this->assertSame($this->b, DB::table('profiles')->where('id', $ana)->value('tenant_id'));
        $this->assertSame('supervisor', collect($r['companies'])->firstWhere('current', true)['role']);
        $this->assertTrue(DB::table('audit_logs')->where('action', 'auth.company_switched')->exists());

        $this->assertStringContainsString('não faz parte', $this->fails(fn () => $this->fn(CompaniesFunction::class, ['action' => 'switch', 'tenantId' => $outra], new Viewer($ana))));
    }

    public function test_pessoa_de_duas_empresas_so_acessa_a_empresa_ativa(): void
    {
        $ana = $this->user('ana@x.test', $this->a, 'tenant_admin');
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $ana, 'tenant_id' => $this->b, 'role' => 'agent', 'created_at' => now()]);

        $v = new Viewer($ana);
        $this->assertSame([$this->a], $v->tenantIds);
        $this->assertTrue($v->isAdminOf($this->a));
        $this->assertFalse($v->canAccessTenant($this->b));
        $this->assertFalse($v->hasRole('agent'));

        $this->fn(CompaniesFunction::class, ['action' => 'switch', 'tenantId' => $this->b], $v);
        $v = new Viewer($ana);
        $this->assertSame([$this->b], $v->tenantIds);
        $this->assertFalse($v->canAccessTenant($this->a));
        $this->assertFalse($v->isAdminOf($this->a));
        $this->assertFalse($v->hasRole('tenant_admin'));
        $this->assertTrue($v->hasRole('agent'));

        // O administrador do sistema continua vendo tudo, mesmo com papel em outra empresa
        $root = $this->user('root@x.test', $this->a, 'super_admin');
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $root, 'tenant_id' => $this->b, 'role' => 'tenant_admin', 'created_at' => now()]);
        DB::table('profiles')->where('id', $root)->update(['tenant_id' => $this->b]);
        $this->assertTrue((new Viewer($root))->isSuperAdmin);
        $this->assertTrue((new Viewer($root))->canAccessTenant($this->a));
    }

    public function test_administrador_adiciona_pessoa_que_ja_tem_conta(): void
    {
        $ana = $this->user('ana@x.test', $this->a);
        $chefe = $this->user('chefe@filial.test', $this->b, 'tenant_admin');
        $input = ['email' => 'ANA@x.test', 'password' => 'qualquer123', 'full_name' => 'Ana', 'tenant_id' => $this->b, 'role' => 'agent'];

        $r = $this->fn(CreateUser::class, $input, new Viewer($chefe));
        $this->assertTrue($r['linked']);
        $this->assertSame($ana, $r['user_id']);
        $this->assertTrue(DB::table('user_roles')->where('user_id', $ana)->where('tenant_id', $this->b)->where('role', 'agent')->exists());
        $this->assertSame($this->a, DB::table('profiles')->where('id', $ana)->value('tenant_id'), 'a empresa ativa não muda');
        $this->assertSame(1, DB::table('users')->where('email', 'ana@x.test')->count());

        // A lista de usuários da filial mostra a Ana
        $rows = $this->actingAs(\App\Models\User::find($chefe))->postJson('/api/rpc/get_users_with_emails', [])->json();
        $this->assertContains($ana, array_column($rows['data'] ?? $rows, 'id'));

        $this->assertStringContainsString('já faz parte', $this->fails(fn () => $this->fn(CreateUser::class, $input, new Viewer($chefe))));
    }

    public function test_sugestoes_de_melhoria(): void
    {
        $ana = $this->user('ana@x.test', $this->a);
        $this->fn(SuggestionsFunction::class, ['action' => 'create', 'category' => 'melhoria', 'message' => 'Filtro por etiqueta no relatório', 'page' => '/advanced-analytics'], new Viewer($ana));
        $this->assertStringContainsString('Escreva', $this->fails(fn () => $this->fn(SuggestionsFunction::class, ['action' => 'create', 'message' => 'oi'], new Viewer($ana))));
        $this->assertStringContainsString('administrador', $this->fails(fn () => $this->fn(SuggestionsFunction::class, ['action' => 'list'], new Viewer($ana))));

        $root = Viewer::service();
        $list = $this->fn(SuggestionsFunction::class, ['action' => 'list'], $root);
        $s = $list['suggestions'][0];
        $this->assertSame('Matriz', $s->tenant_name);
        $this->assertSame('/advanced-analytics', $s->page);
        $this->fn(SuggestionsFunction::class, ['action' => 'update', 'id' => $s->id, 'status' => 'planejada', 'reply' => 'Entra no próximo mês'], $root);

        $mine = $this->fn(SuggestionsFunction::class, ['action' => 'mine'], new Viewer($ana));
        $this->assertSame('planejada', $mine['suggestions'][0]->status);
        $this->assertSame('Entra no próximo mês', $mine['suggestions'][0]->reply);
    }

    public function test_pagina_de_status_junta_avisos_e_conferencias(): void
    {
        $page = $this->getJson('/api/status')->assertOk()->json();
        $this->assertSame('ok', $page['status']);
        $this->assertCount(6, $page['modules']);

        $root = Viewer::service();
        $r = $this->fn(StatusIncidents::class, ['action' => 'save', 'module' => 'whatsapp', 'severity' => 'major', 'title' => 'Conexões caindo'], $root);
        $id = $r['incidents'][0]->id;
        $page = $this->getJson('/api/status')->json();
        $this->assertSame('major', $page['status']);
        $this->assertSame('major', collect($page['modules'])->firstWhere('key', 'whatsapp')['status']);
        $this->assertSame('ok', collect($page['modules'])->firstWhere('key', 'painel')['status']);
        $this->assertSame('Conexões caindo', $page['incidents'][0]['title']);

        $this->fn(StatusIncidents::class, ['action' => 'resolve', 'id' => $id], $root);
        $page = $this->getJson('/api/status')->json();
        $this->assertSame('ok', $page['status']);
        $this->assertSame([], $page['incidents']);
        $this->assertSame('Conexões caindo', $page['history'][0]['title']);

        $ana = $this->user('ana@x.test', $this->a, 'tenant_admin');
        $this->fails(fn () => $this->fn(StatusIncidents::class, ['action' => 'list'], new Viewer($ana)));
    }

    public function test_gerador_de_link_e_status_entram_no_google(): void
    {
        $page = app(PublicSeo::class)->forRequest(Request::create('https://atende.exemplo.com.br/gerador-de-link-whatsapp'));
        $this->assertTrue($page['index']);
        $this->assertSame('https://atende.exemplo.com.br/gerador-de-link-whatsapp', $page['canonical']);
        $this->assertSame('FAQPage', $page['jsonld'][1]['@type']);
        $locs = array_column(app(PublicSeo::class)->sitemap('https://atende.exemplo.com.br'), 'loc');
        $this->assertContains('https://atende.exemplo.com.br/gerador-de-link-whatsapp', $locs);
        $this->assertContains('https://atende.exemplo.com.br/status', $locs);
    }
}
