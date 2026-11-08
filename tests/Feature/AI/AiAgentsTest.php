<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\AI;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\AiAgentsFunction;
use App\Functions\FunctionException;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Agentes de IA do chatbot e chaves de IA do sistema. */
class AiAgentsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private array $channel;

    private string $queue;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Pizzaria', 'slug' => 'pizzaria', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer(Schema::newId());
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $this->channel = Store::system()->find('channels', $ch['id']);
        $this->queue = Schema::newId();
        DB::table('queues')->insert(['id' => $this->queue, 'tenant_id' => $this->tenant, 'name' => 'Vendas']);
        DB::table('ai_knowledge_base')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'type' => 'faq',
            'question' => 'Horário', 'answer' => 'Abrimos todos os dias das 18h às 23h.', 'is_active' => true]);
    }

    private function fn(string $name, array $body, ?Viewer $viewer = null): array
    {
        $req = HttpRequest::create('/', 'POST', $body);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', $name);
        $req->setRouteResolver(fn () => $route);

        return app(AiAgentsFunction::class)->handle($req, $viewer ?? $this->admin);
    }

    private function inbound(string $id, string $text): void
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, '5511999990000', $text, 'Bruno Lima'));
    }

    private function agent(): array
    {
        return $this->fn('ai-agents', ['action' => 'save', 'tenant_id' => $this->tenant, 'agent' => [
            'name' => 'Luna', 'instructions' => 'Atenda os pedidos da pizzaria.', 'handoff_queue_id' => $this->queue, 'max_replies' => 5,
        ]])['agent'];
    }

    private function botMessages(): array
    {
        return DB::table('messages')->where('is_from_contact', false)->orderBy('created_at')->pluck('content')->all();
    }

    public function test_agente_conversa_com_historico_e_passa_para_atendente(): void
    {
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        Http::fake([
            'api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => '{"reply": "Oi Bruno! Abrimos das 18h às 23h.", "handoff": false}']]]]),
            '*' => Http::response(['messages' => [['id' => 'wamid.OUT']]]),
        ]);
        $this->agent();

        $this->inbound('wamid.1', 'Que horas vocês abrem?');
        $this->assertSame(['Oi Bruno! Abrimos das 18h às 23h.'], $this->botMessages());
        Http::assertSent(function (Request $r) {
            if (! str_contains($r->url(), 'api.openai.com')) {
                return false;
            }
            $system = $r['messages'][0]['content'];

            return $r->hasHeader('Authorization', 'Bearer sk-empresa') && str_contains($system, 'Luna') && str_contains($system, 'Atenda os pedidos')
                && str_contains($system, 'Abrimos todos os dias das 18h') && str_contains($r['messages'][1]['content'], 'Cliente: Que horas vocês abrem?');
        });

        $this->inbound('wamid.2', 'Quero falar com um atendente, por favor');
        $ticket = DB::table('tickets')->first();
        $this->assertSame($this->queue, $ticket->queue_id);
        $this->assertFalse((bool) DB::table('ticket_ai_sessions')->where('ticket_id', $ticket->id)->value('is_ai_active'));
        $this->assertCount(2, $this->botMessages());

        // Depois da passagem a IA não responde mais
        $this->inbound('wamid.3', 'Alô?');
        $this->assertCount(2, $this->botMessages());
        $this->assertCount(1, Http::recorded(fn (Request $r) => str_contains($r->url(), 'api.openai.com')));
        $this->assertSame(1, DB::table('ai_usage_logs')->where('tenant_id', $this->tenant)->where('shared_key', false)->count());
    }

    public function test_chaves_do_sistema_com_limite_mensal(): void
    {
        $super = new Viewer(Schema::newId());
        $super->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $super->id, 'name' => 'Root', 'email' => 'root@sistema.test', 'password' => 'x']);
        $this->expectFail(fn () => $this->fn('ai-shared', ['action' => 'status']), 'super');

        $status = $this->fn('ai-shared', ['action' => 'save', 'enabled' => true, 'monthly_limit' => 5, 'keys' => ['openai' => 'sk-sistema-1234'],
            'tenant_limits' => [$this->tenant => 1]], $super);
        $this->assertSame(['openai' => '••••1234'], $status['keys']);

        Http::fake([
            'api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => '{"reply": "Temos pizza de calabresa.", "handoff": false}']]]]),
            '*' => Http::response(['messages' => [['id' => 'wamid.OUT']]]),
        ]);
        $this->agent();
        $this->inbound('wamid.1', 'Quais sabores tem?');
        $this->assertSame(['Temos pizza de calabresa.'], $this->botMessages());
        Http::assertSent(fn (Request $r) => str_contains($r->url(), 'api.openai.com') && $r->hasHeader('Authorization', 'Bearer sk-sistema-1234'));

        $list = $this->fn('ai-agents', ['action' => 'list', 'tenant_id' => $this->tenant]);
        $this->assertSame(['enabled' => true, 'limit' => 1, 'used' => 1], $list['shared']);

        // Limite do mês atingido: o agente passa para um atendente em vez de ficar sem resposta
        $this->inbound('wamid.2', 'E de frango?');
        $this->assertCount(2, $this->botMessages());
        $this->assertSame('ai_error', DB::table('ticket_ai_sessions')->value('reason'));

        $status = $this->fn('ai-shared', ['action' => 'status'], $super);
        $row = collect($status['tenants'])->firstWhere('id', $this->tenant);
        $this->assertSame(1, $row['used']);
        $this->assertSame(1, $row['limit']);
    }

    public function test_teste_do_agente_e_so_admin_gerencia(): void
    {
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        Http::fake(['api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => '{"reply": "Pode deixar, já anotei.", "handoff": false}']]]])]);

        $res = $this->fn('ai-agents', ['action' => 'test', 'tenant_id' => $this->tenant, 'agent' => ['name' => 'Luna'],
            'messages' => [['role' => 'cliente', 'text' => 'Quero uma pizza grande']]]);
        $this->assertSame('Pode deixar, já anotei.', $res['reply']);
        $this->assertFalse($res['handoff']);

        $agent = new Viewer(Schema::newId());
        $agent->tenantIds = [$this->tenant];
        $this->expectFail(fn () => $this->fn('ai-agents', ['action' => 'save', 'tenant_id' => $this->tenant, 'agent' => ['name' => 'X']], $agent), 'admin');
        $this->assertCount(0, $this->fn('ai-agents', ['action' => 'list', 'tenant_id' => $this->tenant], $agent)['agents']);
    }

    private function expectFail(callable $fn, string $why): void
    {
        try {
            $fn();
            $this->fail("Deveria recusar ({$why})");
        } catch (FunctionException) {
            $this->addToAssertionCount(1);
        }
    }
}
