<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\WabaFlowsFunction;
use App\Services\Channels\Drivers\WabaDriver;
use App\Services\Channels\InboundMessageService;
use App\Services\Channels\WabaFlows;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** WhatsApp Flows: construtor, API de Flows da Meta, envio e respostas. */
class WabaFlowsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private array $channel;

    private array $definition = ['screens' => [
        ['title' => 'Seus dados', 'fields' => [
            ['type' => 'heading', 'text' => 'Agende seu horário'],
            ['type' => 'input', 'label' => 'Nome completo', 'required' => true],
            ['type' => 'input', 'label' => 'E-mail', 'input_type' => 'email'],
        ]],
        ['title' => 'Horário', 'button' => 'Agendar', 'fields' => [
            ['type' => 'dropdown', 'label' => 'Serviço', 'options' => ['Corte', 'Barba'], 'required' => true],
            ['type' => 'checkbox', 'label' => 'Extras', 'options' => ['Lavagem', 'Hidratação']],
            ['type' => 'date', 'label' => 'Dia'],
            ['type' => 'optin', 'label' => 'Aceito receber lembretes'],
        ]],
    ]];

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Barbearia', 'slug' => 'barbearia', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Admin', 'email' => 'admin@barbearia.test', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Admin']);
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $this->channel = Store::system()->find('channels', $ch['id']);
        Http::fake([
            'graph.facebook.com/v27.0/WABA1/flows' => Http::response(['id' => 'FLOW1', 'success' => true, 'validation_errors' => []]),
            'graph.facebook.com/v27.0/FLOW1?*' => Http::response(['id' => 'FLOW1', 'name' => 'Agendamento', 'status' => 'DRAFT', 'validation_errors' => [], 'preview' => ['preview_url' => 'https://business.facebook.com/wa/manage/flows/FLOW1/preview']]),
            'graph.facebook.com/*/messages' => Http::response(['messages' => [['id' => 'wamid.FLOWOUT']]]),
            'graph.facebook.com/v27.0/WABA1/message_templates' => Http::response(['id' => 'TPL1', 'status' => 'PENDING', 'category' => 'UTILITY']),
            '*' => Http::response(['success' => true]),
        ]);
    }

    private function fn(array $body): array
    {
        return app(WabaFlowsFunction::class)->handle(HttpRequest::create('/', 'POST', $body), $this->admin);
    }

    public function test_gera_flow_json_valido_com_dados_entre_telas(): void
    {
        $json = WabaFlows::toFlowJson($this->definition);
        $this->assertSame(WabaFlows::JSON_VERSION, $json['version']);
        [$a, $b] = $json['screens'];
        $this->assertSame(['TELA_A', 'TELA_B'], [$a['id'], $b['id']]);

        $formA = $a['layout']['children'][0]['children'];
        $this->assertSame('TextHeading', $formA[0]['type']);
        $this->assertSame(['type' => 'TextInput', 'name' => 'nome_completo', 'label' => 'Nome completo', 'required' => true, 'input-type' => 'text'], $formA[1]);
        $this->assertSame('email', $formA[2]['input-type']);
        $footerA = end($formA);
        $this->assertSame('navigate', $footerA['on-click-action']['name']);
        $this->assertSame('TELA_B', $footerA['on-click-action']['next']['name']);
        $this->assertSame('${form.nome_completo}', $footerA['on-click-action']['payload']->nome_completo);

        // A tela B recebe os dados da A e a última envia tudo
        $this->assertSame('string', $b['data']['nome_completo']['type']);
        $this->assertTrue($b['terminal']);
        $formB = $b['layout']['children'][0]['children'];
        $this->assertSame('CheckboxGroup', $formB[1]['type']);
        $this->assertSame([['id' => '1_corte', 'title' => 'Corte'], ['id' => '2_barba', 'title' => 'Barba']], $formB[0]['data-source']);
        $complete = end($formB)['on-click-action'];
        $this->assertSame('complete', $complete['name']);
        $this->assertSame('Agendar', end($formB)['label']);
        $this->assertSame('${data.nome_completo}', $complete['payload']->nome_completo);
        $this->assertSame('${form.aceito_receber_lembretes}', $complete['payload']->aceito_receber_lembretes);
        $this->assertStringNotContainsString('"__example__":null', json_encode($json));
    }

    public function test_cria_publica_envia_e_recebe_respostas(): void
    {
        $flow = $this->fn(['action' => 'save', 'channel_id' => $this->channel['id'], 'name' => 'Agendamento', 'categories' => ['APPOINTMENT_BOOKING', 'INVALIDA'],
            'definition' => $this->definition, 'cta' => 'Agendar', 'body' => 'Escolha o melhor horário'])['flow'];
        $this->assertSame('FLOW1', $flow['meta_flow_id']);
        $this->assertSame(['APPOINTMENT_BOOKING'], $flow['categories']);
        $this->assertStringContainsString('/preview', $flow['preview_url']);
        Http::assertSent(fn (Request $r) => $r->url() === WabaDriver::graph().'/WABA1/flows' && str_contains((string) $r['flow_json'], 'TELA_A'));

        // Editar em rascunho troca o JSON pela API de assets
        $this->fn(['action' => 'save', 'id' => $flow['id'], 'name' => 'Agendamento', 'definition' => $this->definition]);
        Http::assertSent(fn (Request $r) => $r->url() === WabaDriver::graph().'/FLOW1/assets');

        $this->fn(['action' => 'publish', 'id' => $flow['id']]);
        Http::assertSent(fn (Request $r) => $r->url() === WabaDriver::graph().'/FLOW1/publish');

        // Envio na conversa: mensagem com o botão do Flow e token que identifica o Flow
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511999990000']);
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'channel' => 'waba', 'channel_id' => $this->channel['id'], 'status' => 'open']);
        Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'content' => 'Quero agendar', 'is_from_contact' => true, 'status' => 'received']);
        $sent = $this->fn(['action' => 'send', 'id' => $flow['id'], 'ticket_id' => $ticket['id']]);
        $msg = Store::system()->find('messages', $sent['message_id']);
        $this->assertSame('Escolha o melhor horário', $msg['content']);
        Http::assertSent(function (Request $r) {
            $p = $r['interactive']['action']['parameters'] ?? null;

            return str_ends_with($r->url(), '/PN1/messages') && ($r['interactive']['type'] ?? null) === 'flow'
                && $p['flow_id'] === 'FLOW1' && $p['flow_cta'] === 'Agendar' && str_starts_with($p['flow_token'], 'of_');
        });
        $token = $msg['payload']['rich']['flow']['token'];

        // Resposta do cliente pelo webhook
        $req = HttpRequest::create('/', 'POST', ['entry' => [['changes' => [['field' => 'messages', 'value' => ['metadata' => ['phone_number_id' => 'PN1'],
            'contacts' => [['wa_id' => '5511999990000', 'profile' => ['name' => 'Ana']]],
            'messages' => [['id' => 'wamid.R1', 'from' => '5511999990000', 'type' => 'interactive', 'interactive' => ['type' => 'nfm_reply', 'nfm_reply' => [
                'name' => 'flow', 'body' => 'Sent', 'response_json' => json_encode(['flow_token' => $token, 'nome_completo' => 'Ana Souza', 'servico' => '1_corte', 'extras' => ['1_lavagem']]),
            ]]]]]]]]]]);
        foreach (app(WabaDriver::class)->parseWebhook($req, $this->channel)->messages as $in) {
            app(InboundMessageService::class)->handle($in);
        }

        $responses = $this->fn(['action' => 'responses', 'id' => $flow['id']])['responses'];
        $this->assertCount(1, $responses);
        $this->assertSame('Ana Souza', $responses[0]['response']['nome_completo']);
        $this->assertSame('Ana', $responses[0]['contact_name']);
        $inbound = DB::table('messages')->where('external_message_id', 'wamid.R1')->first();
        $this->assertStringContainsString('nome completo: Ana Souza', $inbound->content);

        $csv = $this->fn(['action' => 'export', 'id' => $flow['id']])['csv'];
        $this->assertStringContainsString('"Nome completo"', $csv);
        $this->assertStringContainsString('"Ana Souza"', $csv);
        $this->assertStringContainsString('"1_lavagem"', $csv);

        $this->assertSame(1, $this->fn(['action' => 'list', 'tenant_id' => $this->tenant])['flows'][0]['responses']);
    }

    public function test_publicado_nao_muda_e_so_admin_gerencia(): void
    {
        $flow = $this->fn(['action' => 'save', 'channel_id' => $this->channel['id'], 'name' => 'Pesquisa', 'definition' => $this->definition])['flow'];
        DB::table('waba_flows')->where('id', $flow['id'])->update(['status' => 'PUBLISHED']);
        try {
            $this->fn(['action' => 'save', 'id' => $flow['id'], 'name' => 'Pesquisa 2', 'definition' => $this->definition]);
            $this->fail('Flow publicado não pode mudar');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('Duplique', $e->getMessage());
        }

        $agent = new Viewer;
        $agent->id = Schema::newId();
        $agent->tenantIds = [$this->tenant];
        $this->expectException(FunctionException::class);
        app(WabaFlowsFunction::class)->handle(HttpRequest::create('/', 'POST', ['action' => 'publish', 'id' => $flow['id']]), $agent);
    }

    public function test_modelo_com_botao_de_flow_para_fora_da_janela(): void
    {
        $flow = $this->fn(['action' => 'save', 'channel_id' => $this->channel['id'], 'name' => 'Agendamento', 'categories' => ['APPOINTMENT_BOOKING'], 'definition' => $this->definition, 'cta' => 'Agendar'])['flow'];

        try {
            $this->fn(['action' => 'template', 'id' => $flow['id']]);
            $this->fail('Rascunho não pode virar modelo');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('Publique', $e->getMessage());
        }

        DB::table('waba_flows')->where('id', $flow['id'])->update(['status' => 'PUBLISHED']);
        $tpl = $this->fn(['action' => 'template', 'id' => $flow['id'], 'template_name' => 'Agende já!', 'category' => 'utility', 'body' => 'Olá! Agende seu horário.'])['template'];
        $this->assertSame('agende_ja', $tpl['name']);
        $this->assertSame('UTILITY', $tpl['category']);
        Http::assertSent(function (Request $r) {
            if (! str_ends_with($r->url(), '/WABA1/message_templates')) {
                return false;
            }
            $button = $r['components'][1]['buttons'][0] ?? [];

            return $button['type'] === 'FLOW' && $button['flow_id'] === 'FLOW1' && $button['navigate_screen'] === 'TELA_A' && $button['text'] === 'Agendar';
        });
        $this->assertTrue(DB::table('waba_templates')->where('channel_id', $this->channel['id'])->where('template_name', 'agende_ja')->exists());

        // O envio do modelo (disparo, atendimento) completa o botão com o flow_token do Flow
        app(WabaDriver::class)->sendTemplate($this->channel, '5511999990000', 'agende_ja', 'pt_BR');
        $token = null;
        Http::assertSent(function (Request $r) use (&$token) {
            if (! str_ends_with($r->url(), '/messages') || ($r['type'] ?? null) !== 'template') {
                return false;
            }
            $c = collect($r['template']['components'] ?? [])->firstWhere('sub_type', 'flow');
            $token = $c['parameters'][0]['action']['flow_token'] ?? null;

            return $c && $c['index'] === '0';
        });
        $this->assertStringStartsWith('of_'.$flow['id'].'_', (string) $token);

        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511999990000']);
        WabaFlows::recordResponse($this->channel, $contact, [], [], $token, ['nome_completo' => 'Ana']);
        $this->assertSame(1, DB::table('waba_flow_responses')->where('flow_id', $flow['id'])->count());
    }
}
