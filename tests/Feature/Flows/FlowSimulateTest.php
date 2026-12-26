<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Flows;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FlowTest;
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

/** Fluxos, parte 2: botão Testar (sem enviar nada), menu com opções de outro sistema e modelo do WhatsApp. */
class FlowSimulateTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $queue;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Clínica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->queue = Schema::newId();
        DB::table('queues')->insert(['id' => $this->queue, 'tenant_id' => $this->tenant, 'name' => 'Recepção']);
        $this->admin = new Viewer(Schema::newId());
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
    }

    private function test(array $nodes, array $edges, array $messages, ?Viewer $viewer = null): array
    {
        $req = HttpRequest::create('/', 'POST', ['tenant_id' => $this->tenant, 'nodes' => $nodes, 'edges' => $edges, 'messages' => $messages]);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', 'flow-test');
        $req->setRouteResolver(fn () => $route);

        return app(FlowTest::class)->handle($req, $viewer ?? $this->admin);
    }

    /** Menu com horários vindos de outro sistema, depois etiqueta e fila. */
    private function design(): array
    {
        return [[
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 'm', 'type' => 'message', 'data' => ['text' => 'Olá, {first_name}!']],
            ['id' => 'menu', 'type' => 'menu', 'data' => ['text' => 'Escolha o horário:', 'variable' => 'horario',
                'source_url' => 'https://agenda.exemplo.com/horarios?nome={name}', 'source_path' => 'data.slots', 'source_label' => 'hora', 'source_value' => 'id']],
            ['id' => 'tag', 'type' => 'tag', 'data' => ['tags' => 'agendou']],
            ['id' => 'q', 'type' => 'queue', 'data' => ['queue_id' => $this->queue, 'text' => 'Confirmado {horario} (código {horario_valor}). Indo para {queue_name}.']],
            ['id' => 'none', 'type' => 'message', 'data' => ['text' => 'Sem horários hoje.']],
        ], [
            ['source' => 's', 'target' => 'm'], ['source' => 'm', 'target' => 'menu'],
            ['source' => 'menu', 'sourceHandle' => 'chosen', 'target' => 'tag'], ['source' => 'menu', 'sourceHandle' => 'fail', 'target' => 'none'],
            ['source' => 'tag', 'target' => 'q'],
        ]];
    }

    public function test_testar_conversa_sem_enviar_nem_gravar(): void
    {
        Http::fake(['agenda.exemplo.com/*' => Http::response(['data' => ['slots' => [['id' => 'A9', 'hora' => '09:00'], ['id' => 'B10', 'hora' => '10:30'], ['hora' => '']]]])]);
        [$nodes, $edges] = $this->design();
        $before = [DB::table('flows')->count(), DB::table('tickets')->count(), DB::table('contacts')->count(), DB::table('messages')->count(), DB::table('flow_sessions')->count()];

        $r = $this->test($nodes, $edges, ['oi']);
        $this->assertSame('waiting', $r['status']);
        $this->assertSame(['Olá, Cliente!', "Escolha o horário:\n\n1. 09:00\n2. 10:30"], array_column($r['replies'], 'text'));
        $url = Http::recorded()[0][0]->url();
        $this->assertSame('https://agenda.exemplo.com/horarios?nome=Cliente%20de%20teste', $url);

        // a conversa é refeita com todas as mensagens; a escolha segue pela saída "Escolheu uma opção"
        $r = $this->test($nodes, $edges, ['oi', '2']);
        $this->assertSame('done', $r['status']);
        $this->assertSame(['10:30', 'B10'], [$r['variables']['horario'], $r['variables']['horario_valor']]);
        $after = array_values(array_filter($r['replies'], fn ($x) => $x['after'] === 1));
        $this->assertSame(['⚙️ Etiqueta o contato: agendou', 'Confirmado 10:30 (código B10). Indo para Recepção.', '⚙️ Transfere para a fila Recepção'], array_column($after, 'text'));

        // nada ficou gravado
        $this->assertSame($before, [DB::table('flows')->count(), DB::table('tickets')->count(), DB::table('contacts')->count(), DB::table('messages')->count(), DB::table('flow_sessions')->count()]);

        // outra empresa não testa
        $other = new Viewer(Schema::newId());
        $this->expectException(FunctionException::class);
        $this->test($nodes, $edges, ['oi'], $other);
    }

    public function test_menu_de_outro_sistema_fora_do_ar_segue_por_sem_opcoes(): void
    {
        Http::fake(['agenda.exemplo.com/*' => Http::response('erro', 500)]);
        [$nodes, $edges] = $this->design();
        $r = $this->test($nodes, $edges, ['oi']);
        $this->assertSame(['Olá, Cliente!', 'Sem horários hoje.'], array_column($r['replies'], 'text'));
        $this->assertSame('done', $r['status']);
    }

    public function test_menu_de_outro_sistema_na_conversa_de_verdade(): void
    {
        Http::fake(['agenda.exemplo.com/*' => Http::response(['data' => ['slots' => [['id' => 'A9', 'hora' => '09:00'], ['id' => 'B10', 'hora' => '10:30']]]]),
            'graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
        [$nodes, $edges] = $this->design();
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $channel = Store::system()->find('channels', $ch['id']);
        DB::table('flows')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Agenda', 'is_active' => true, 'trigger_type' => 'new_ticket',
            'channel_ids' => '[]', 'nodes' => json_encode($nodes), 'edges' => json_encode($edges), 'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now()]);
        $in = fn (string $id, string $t) => app(InboundMessageService::class)->handle(new InboundMessage($channel, $id, '5511999990000', $t, 'Ana Lima'));
        $in('wamid.1', 'oi');
        $in('wamid.2', '09:00');
        $ticket = DB::table('tickets')->first();
        $this->assertSame($this->queue, $ticket->queue_id);
        $this->assertSame(['agendou'], json_decode(DB::table('contacts')->value('tags'), true));
        $this->assertContains('Confirmado 09:00 (código A9). Indo para Recepção.', DB::table('messages')->where('is_from_contact', false)->pluck('content')->all());
    }

    public function test_modelo_do_whatsapp_no_fluxo(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $channel = Store::system()->find('channels', $ch['id']);
        $nodes = [
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 't', 'type' => 'template', 'data' => ['channel_id' => $channel['id'], 'template_name' => 'retorno_orcamento', 'template_language' => 'pt_BR',
                'params' => ['1' => '{first_name}'], 'text' => 'Seu orçamento está pronto, {first_name}!']],
        ];
        DB::table('flows')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Modelo', 'is_active' => true, 'trigger_type' => 'new_ticket',
            'channel_ids' => '[]', 'nodes' => json_encode($nodes), 'edges' => json_encode([['source' => 's', 'target' => 't']]), 'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now()]);
        app(InboundMessageService::class)->handle(new InboundMessage($channel, 'wamid.1', '5511999990000', 'oi', 'Ana Lima'));

        $sent = collect(Http::recorded(fn (Request $r) => str_contains($r->url(), '/messages')))->map(fn ($x) => $x[0]->data())->values();
        $this->assertSame('template', $sent[0]['type']);
        $this->assertSame('retorno_orcamento', $sent[0]['template']['name']);
        $this->assertSame('Ana', $sent[0]['template']['components'][0]['parameters'][0]['text']);

        // no teste aparece o nome do modelo
        $r = $this->test($nodes, [['source' => 's', 'target' => 't']], ['oi']);
        $this->assertSame(['📄 Modelo do WhatsApp: retorno_orcamento'], array_column($r['replies'], 'text'));
    }
}
