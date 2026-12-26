<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Integrations;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\ApiTokens;
use App\Functions\CustomActionsFunction;
use App\Services\Events\EventBus;
use App\Services\Integrations\Integrations;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Fase 10a: IPs nos tokens, login integrado, ações personalizadas assinadas, eventos e filtros dos webhooks, empresa pela API. */
class IntegrationsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $admin;

    private function viewer(string $id, bool $admin = true): Viewer
    {
        $v = new Viewer;
        $v->id = $id;
        $v->tenantIds = [$this->tenant];
        $v->adminTenantIds = $admin ? [$this->tenant] : [];
        $v->roles = [['role' => $admin ? 'tenant_admin' : 'agent', 'tenant_id' => $this->tenant]];

        return $v;
    }

    private function user(string $email, string $role = 'tenant_admin'): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Ana', 'email' => $email, 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => 'Ana', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role, 'created_at' => now()]);

        return $id;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = $this->user('ana@loja.test');
    }

    private function token(array $input): string
    {
        $r = app(ApiTokens::class)->handle(Request::create('/', 'POST', ['action' => 'create', 'tenant_id' => $this->tenant, 'name' => 'ERP'] + $input), $this->viewer($this->admin));

        return $r['token'];
    }

    public function test_token_so_aceita_os_ips_liberados(): void
    {
        $tok = $this->token(['allowed_ips' => "200.150.10.0/24\n10.0.0.9"]);
        $h = ['Authorization' => "Bearer $tok"];
        $this->withServerVariables(['REMOTE_ADDR' => '200.150.10.77'])->getJson('/api/v1/canais', $h)->assertOk();
        $this->withServerVariables(['REMOTE_ADDR' => '8.8.8.8'])->getJson('/api/v1/canais', $h)->assertForbidden();

        $this->expectException(\App\Functions\FunctionException::class);
        $this->token(['allowed_ips' => '999.1.1.1']);
    }

    public function test_login_integrado_entra_uma_vez_so(): void
    {
        $agent = $this->user('bia@loja.test', 'agent');
        $sem = $this->token([]);
        $this->postJson('/api/v1/login-link', ['email' => 'bia@loja.test'], ['Authorization' => "Bearer $sem"])->assertForbidden();

        $tok = $this->token(['allow_login' => true]);
        $h = ['Authorization' => "Bearer $tok"];
        $this->postJson('/api/v1/login-link', ['email' => 'ninguem@x.test'], $h)->assertStatus(422);
        $url = $this->postJson('/api/v1/login-link', ['email' => 'BIA@loja.test', 'redirect' => '/tickets'], $h)->assertOk()->json('data.url');
        $path = parse_url($url, PHP_URL_PATH);
        $this->get($path)->assertRedirect('/tickets');
        $this->assertAuthenticatedAs(\App\Models\User::find($agent));
        auth()->logout();
        $this->get($path)->assertRedirect('/auth?erro=link');
        $this->assertGuest();

        // redirecionamento para fora é ignorado
        $url = $this->postJson('/api/v1/login-link', ['email' => 'bia@loja.test', 'redirect' => '//evil.test'], $h)->json('data.url');
        $this->get(parse_url($url, PHP_URL_PATH))->assertRedirect('/dashboard');
    }

    public function test_acao_personalizada_abre_com_token_assinado_e_respeita_o_perfil(): void
    {
        $agent = $this->user('bia@loja.test', 'agent');
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Bruno', 'phone' => '5511999990000']);
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'channel' => 'whatsapp', 'status' => 'open']);
        $action = Store::system()->insert('custom_actions', ['tenant_id' => $this->tenant, 'name' => 'Pedidos', 'url' => 'https://erp.test/pedidos?x=1', 'roles' => ['tenant_admin']]);

        $r = app(CustomActionsFunction::class)->handle(Request::create('/', 'POST', ['id' => $action['id'], 'ticketId' => $ticket['id']]), $this->viewer($this->admin));
        $this->assertStringStartsWith('https://erp.test/pedidos?x=1&omniflow_token=', $r['url']);
        [$head, $body, $sig] = explode('.', explode('omniflow_token=', $r['url'])[1]);
        $secret = DB::table('tenants')->where('id', $this->tenant)->value('actions_secret');
        $this->assertSame(rtrim(strtr(base64_encode(hash_hmac('sha256', "$head.$body", $secret, true)), '+/', '-_'), '='), $sig);
        $claims = json_decode(base64_decode(strtr($body, '-_', '+/')), true);
        $this->assertSame(['Bruno', $this->admin, $ticket['id']], [$claims['contact']['name'], $claims['user']['id'], $claims['ticket']['id']]);
        $this->assertLessThanOrEqual(time() + Integrations::TOKEN_TTL, $claims['exp']);

        try {
            app(CustomActionsFunction::class)->handle(Request::create('/', 'POST', ['id' => $action['id']]), $this->viewer($agent, false));
            $this->fail('atendente não deveria abrir');
        } catch (\App\Functions\FunctionException $e) {
            $this->assertSame(403, $e->status);
        }

        $this->expectException(\App\Data\DataException::class);
        Store::system()->insert('custom_actions', ['tenant_id' => $this->tenant, 'name' => 'X', 'url' => 'javascript:alert(1)']);
    }

    public function test_novos_eventos_e_filtro_por_canal(): void
    {
        config(['queue.default' => 'sync']);
        Http::fake(['hooks.test/*' => Http::response('ok')]);
        $ch1 = Schema::newId();
        $ch2 = Schema::newId();
        DB::table('webhook_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'webhook_url' => 'https://hooks.test/a', 'webhook_token' => 'seg', 'gateway' => 'custom', 'is_active' => true,
            'events' => json_encode(['lead.stage_changed', 'lead.won', 'contact.tags_changed', 'note.created', 'message.received']), 'filters' => json_encode(['channel_ids' => [$ch1]]), 'created_at' => now()]);

        $this->assertTrue(EventBus::passes(json_encode(['channel_ids' => [$ch1]]), ['channel_id' => $ch1]));
        $this->assertFalse(EventBus::passes(json_encode(['channel_ids' => [$ch1]]), ['channel_id' => $ch2]));
        $this->assertTrue(EventBus::passes(json_encode(['channel_ids' => [$ch1]]), ['id' => 'venda']));

        $c1 = Schema::newId();
        $c2 = Schema::newId();
        DB::table('crm_columns')->insert([['id' => $c1, 'tenant_id' => $this->tenant, 'name' => 'Novo', 'position' => 0, 'created_at' => now(), 'updated_at' => now()], ['id' => $c2, 'tenant_id' => $this->tenant, 'name' => 'Proposta', 'position' => 1, 'created_at' => now(), 'updated_at' => now()]]);
        $lead = Store::system()->insert('crm_leads', ['tenant_id' => $this->tenant, 'column_id' => $c1, 'name' => 'Bruno']);
        Store::system()->update('crm_leads', $lead['id'], ['column_id' => $c2]);
        Store::system()->update('crm_leads', $lead['id'], ['status' => 'won']);
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Bruno', 'tags' => ['cliente']]);
        Store::system()->update('contacts', $contact['id'], ['tags' => ['cliente', 'vip']]);

        $events = Http::recorded()->map(fn ($p) => $p[0]->header('X-OmniFlow-Event')[0])->all();
        $this->assertSame(['lead.stage_changed', 'lead.won', 'contact.tags_changed'], $events);
        $tags = Http::recorded()->last()[0]->data();
        $this->assertSame(['vip'], $tags['data']['tags_added']);
    }

    public function test_parceiro_cria_cliente_pela_api(): void
    {
        $tok = $this->token([]);
        $h = ['Authorization' => "Bearer $tok"];
        $this->postJson('/api/v1/empresas', ['name' => 'Cliente'], $h)->assertForbidden();

        DB::table('tenants')->where('id', $this->tenant)->update(['is_partner' => true]);
        $res = $this->postJson('/api/v1/empresas', ['name' => 'Padaria Sol', 'admin_name' => 'Rui', 'admin_email' => 'rui@sol.test', 'admin_password' => 'senha-forte-1'], $h);
        $res->assertCreated()->assertJsonPath('data.name', 'Padaria Sol');
        $this->assertSame($this->tenant, DB::table('tenants')->where('name', 'Padaria Sol')->value('parent_tenant_id'));
        $this->postJson('/api/v1/empresas', ['name' => 'Outra', 'admin_name' => 'Rui', 'admin_email' => 'rui@sol.test', 'admin_password' => 'senha-forte-1'], $h)->assertStatus(422);
    }
}
