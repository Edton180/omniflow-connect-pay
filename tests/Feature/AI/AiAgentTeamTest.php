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

/** Equipe de agentes de IA: supervisor, habilidades, tom, quebra de textos, modo silencioso e histórico. */
class AiAgentTeamTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private array $channel;

    private string $queue;

    private string $column;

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
        DB::table('queues')->insert(['id' => $this->queue, 'tenant_id' => $this->tenant, 'name' => 'Financeiro']);
        $this->column = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $this->column, 'tenant_id' => $this->tenant, 'name' => 'Proposta', 'position' => 1]);
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
    }

    private function fn(array $body): array
    {
        $req = HttpRequest::create('/', 'POST', $body + ['tenant_id' => $this->tenant]);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', 'ai-agents');
        $req->setRouteResolver(fn () => $route);

        return app(AiAgentsFunction::class)->handle($req, $this->admin);
    }

    private function save(array $agent): array
    {
        return $this->fn(['action' => 'save', 'agent' => $agent])['agent'];
    }

    private function inbound(string $id, string $text): void
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, '5511999990000', $text, 'Bruno Lima'));
    }

    private function botMessages(): array
    {
        return DB::table('messages')->where('is_from_contact', false)->orderBy('created_at')->pluck('content')->all();
    }

    private function ai(string ...$replies): void
    {
        $seq = Http::sequence();
        foreach ($replies as $r) {
            $seq->push(['choices' => [['message' => ['content' => $r]]]]);
        }
        Http::fake(['api.openai.com/*' => $seq, '*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
    }

    public function test_supervisor_passa_para_o_agente_certo_que_usa_habilidades(): void
    {
        $vendas = $this->save(['name' => 'Vendas', 'description' => 'Pedidos e orçamentos', 'tone' => 'formal', 'reply_length' => 'medium',
            'split_messages' => true, 'channel_ids' => [$this->channel['id']], 'skills' => [
                ['type' => 'tag'], ['type' => 'contact'], ['type' => 'crm', 'column_ids' => [$this->column], 'when' => 'Quando pedir orçamento'],
            ]]);
        $this->save(['name' => 'Suporte', 'description' => 'Problemas com pedidos', 'channel_ids' => [$this->channel['id']]]);
        $sup = $this->save(['name' => 'Recepção', 'role' => 'supervisor', 'team_ids' => [$vendas['id']], 'channel_ids' => [$this->channel['id']]]);
        // o primeiro agente ativo do canal é por ordem de nome: deixa só o supervisor no canal até a passagem
        DB::table('ai_agents')->whereIn('name', ['Suporte'])->update(['is_active' => false]);
        DB::table('ai_agents')->where('id', $vendas['id'])->update(['channel_ids' => json_encode(['outro'])]);
        $this->assertSame('supervisor', $sup['role']);
        $this->assertSame([$vendas['id']], $sup['team_ids']);

        $this->ai('{"agent_id": "'.$vendas['id'].'", "reply": ""}',
            '{"reply": "Claro, Bruno!\n\nJá anotei seu orçamento.", "handoff": false, "actions": ['
            .'{"type":"tag","add":["orçamento"]},{"type":"contact","email":"bruno@exemplo.com"},'
            .'{"type":"crm","column_id":"'.$this->column.'","value":150},{"type":"close"}]}');
        $this->inbound('wamid.1', 'Quero um orçamento de 3 pizzas');

        $this->assertSame(['Claro, Bruno!', 'Já anotei seu orçamento.'], $this->botMessages());
        $contact = DB::table('contacts')->first();
        $this->assertSame(['orçamento'], json_decode($contact->tags, true));
        $this->assertSame('bruno@exemplo.com', $contact->email);
        $lead = DB::table('crm_leads')->first();
        $this->assertSame($this->column, $lead->column_id);
        $this->assertEquals(150, $lead->value);
        $ticket = DB::table('tickets')->first();
        $this->assertSame($vendas['id'], DB::table('ticket_ai_sessions')->where('ticket_id', $ticket->id)->value('agent_id'));
        $this->assertNotSame('closed', $ticket->status);

        $system = Http::recorded(fn (Request $r) => str_contains($r->url(), 'api.openai.com'))[1][0]['messages'][0]['content'];
        $this->assertStringContainsString('formal e cordial', $system);
        $this->assertStringContainsString('Quando pedir orçamento', $system);
        $this->assertStringNotContainsString('"type":"close"', $system);

        $logs = DB::table('ai_agent_logs')->orderBy('created_at')->pluck('kind')->all();
        $this->assertContains('route', $logs);
        $this->assertContains('blocked', $logs);
        $this->assertSame(3, DB::table('ai_agent_logs')->where('kind', 'action')->count());
        $this->assertSame(1, DB::table('ai_agent_logs')->where('kind', 'reply')->count());
    }

    public function test_transferir_concluir_e_agente_silencioso(): void
    {
        $a = $this->save(['name' => 'Atendente', 'channel_ids' => [$this->channel['id']], 'skills' => [
            ['type' => 'transfer', 'queue_ids' => [$this->queue]], ['type' => 'close'],
        ]]);
        // uma resposta da IA para cada parte do teste
        $this->ai('{"reply": "Vou passar para o financeiro.", "handoff": false, "actions": [{"type":"transfer","queue_id":"'.$this->queue.'"}]}',
            '{"reply": "Por nada!", "handoff": false, "actions": [{"type":"close","reason":"Dúvida respondida"}]}',
            '{"reply": "não deve sair", "handoff": false, "actions": [{"type":"tag","add":["lead"]}]}');
        $this->inbound('wamid.1', 'Quero a segunda via do boleto');
        $ticket = DB::table('tickets')->first();
        $this->assertSame($this->queue, $ticket->queue_id);
        $this->assertFalse((bool) DB::table('ticket_ai_sessions')->where('ticket_id', $ticket->id)->value('is_ai_active'));
        $this->assertSame(['Vou passar para o financeiro.'], $this->botMessages());

        // concluir
        DB::table('tickets')->delete();
        DB::table('ticket_ai_sessions')->delete();
        DB::table('conversation_metadata')->delete();
        DB::table('messages')->delete();
        $this->inbound('wamid.2', 'Obrigado, era só isso');
        $ticket = DB::table('tickets')->first();
        $this->assertSame('closed', $ticket->status);
        $this->assertSame('Dúvida respondida', $ticket->close_reason);

        // silencioso: roda a habilidade e não responde
        DB::table('tickets')->delete();
        DB::table('ticket_ai_sessions')->delete();
        DB::table('conversation_metadata')->delete();
        DB::table('messages')->delete();
        $this->fn(['action' => 'save', 'id' => $a['id'], 'agent' => ['name' => 'Atendente', 'channel_ids' => [$this->channel['id']], 'silent' => true, 'skills' => [['type' => 'tag']]]]);
        $this->inbound('wamid.3', 'Oi');
        $this->assertNotContains('não deve sair', $this->botMessages());
        $this->assertSame(['lead'], json_decode(DB::table('contacts')->value('tags'), true));
    }

    public function test_validacao_e_teste_mostra_acoes_sem_rodar(): void
    {
        $other = Schema::newId();
        $t2 = Schema::newId();
        DB::table('tenants')->insert(['id' => $t2, 'name' => 'Outra', 'slug' => 'outra', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('queues')->insert(['id' => $other, 'tenant_id' => $t2, 'name' => 'Outra empresa']);
        foreach ([
            [['name' => 'X', 'role' => 'supervisor', 'team_ids' => []], 'equipe'],
            [['name' => 'X', 'skills' => [['type' => 'transfer', 'queue_ids' => [$other]]]], 'fila'],
        ] as [$agent, $why]) {
            try {
                $this->save($agent);
                $this->fail("Devia recusar ({$why})");
            } catch (FunctionException $e) {
                $this->assertStringContainsString($why, $e->getMessage());
            }
        }

        $this->ai('{"reply": "Pronto!", "handoff": false, "actions": [{"type":"tag","add":["vip"]}]}');
        $res = $this->fn(['action' => 'test', 'agent' => ['name' => 'Teste', 'skills' => [['type' => 'tag']]],
            'messages' => [['role' => 'cliente', 'text' => 'Sou cliente antigo']]]);
        $this->assertSame([['type' => 'tag', 'add' => ['vip']]], $res['actions']);
        $this->assertSame(0, DB::table('ai_agent_logs')->count());
    }
}
