<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\MessageAction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Regras e recursos das APIs dos canais: janela de 24 h do WhatsApp oficial, tag
 * HUMAN_AGENT do Messenger, template, resposta citada, confirmação de leitura,
 * reação, apagar e editar (WhatsApp Cloud, Messenger, Telegram, Z-API).
 */
class ChannelActionsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync', 'app.url' => 'https://omniflow.test']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        Http::fake([
            'graph.facebook.com/*/messages' => fn (Request $r) => Http::response(str_contains($r->url(), 'PHONE1') ? ['messages' => [['id' => 'wamid.OUT'.rand()]]] : ['recipient_id' => 'x', 'message_id' => 'm_OUT1']),
            'api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 77]]),
            'api.z-api.io/*' => Http::response(['zaapId' => 'Z0', 'messageId' => 'ZOUT1']),
            '*' => Http::response(['ok' => true]),
        ]);
    }

    /** Canal, contato e ticket; $hoursAgo = quando o cliente escreveu pela última vez (null = nunca). */
    private function conversation(string $type, array $creds, array $contact, ?int $hoursAgo): array
    {
        $db = Store::system();
        $ch = $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => $type, 'type' => $type, 'status' => 'active', 'config' => $creds]);
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente'] + $contact);
        $t = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => $type, 'channel_id' => $ch['id'], 'status' => 'open']);
        $in = null;
        if ($hoursAgo !== null) {
            $in = Schema::newId();
            DB::table('messages')->insert(['id' => $in, 'ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => 'Oi', 'is_from_contact' => true, 'status' => 'received', 'external_message_id' => 'IN-1', 'created_at' => now()->subHours($hoursAgo)]);
        }

        return [$t, $in];
    }

    private function agentSays(array $ticket, string $text, array $payload = []): array
    {
        $m = Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $ticket['contact_id'], 'content' => $text, 'is_from_contact' => false, 'status' => 'sending', 'payload' => $payload ?: null]);

        return Store::system()->find('messages', $m['id']);
    }

    private function act(array $body): array
    {
        return app(MessageAction::class)->handle(HttpRequest::create('/', 'POST', $body), $this->admin);
    }

    private const WABA = ['phone_number_id' => 'PHONE1', 'access_token' => 'EAAG'];

    public function test_whatsapp_oficial_janela_template_citacao_e_leitura(): void
    {
        // Sem mensagem do cliente nas últimas 24 h: texto livre é bloqueado com explicação
        [$t] = $this->conversation('whatsapp', self::WABA, ['phone' => '5511988887777'], 30);
        $m = $this->agentSays($t, 'Olá');
        $this->assertSame('failed', $m['status']);
        $this->assertStringContainsString('24 horas', $m['error_message']);

        // Template aprovado passa
        $m = $this->agentSays($t, '', ['rich' => ['type' => 'template', 'templateName' => 'boas_vindas', 'languageCode' => 'pt_BR']]);
        $this->assertSame('sent', $m['status'], (string) $m['error_message']);
        Http::assertSent(fn (Request $r) => ($r['type'] ?? '') === 'template' && $r['template']['name'] === 'boas_vindas');

        // Dentro da janela: resposta citando a mensagem do cliente + confirmação de leitura
        [$t2, $in] = $this->conversation('whatsapp', self::WABA, ['phone' => '5511977776666'], 1);
        $m = $this->agentSays($t2, 'Respondendo', ['reply_to_message_id' => $in]);
        $this->assertSame('sent', $m['status'], (string) $m['error_message']);
        Http::assertSent(fn (Request $r) => ($r['text']['body'] ?? '') === 'Respondendo' && ($r['context']['message_id'] ?? '') === 'IN-1');
        Http::assertSent(fn (Request $r) => ($r['status'] ?? '') === 'read' && ($r['message_id'] ?? '') === 'IN-1');

        // Reação funciona; apagar não é permitido pela Cloud API
        $res = $this->act(['action' => 'react', 'messageId' => $in, 'emoji' => '👍']);
        $this->assertSame('👍', $res['message']['payload']['agent_reaction']);
        Http::assertSent(fn (Request $r) => ($r['type'] ?? '') === 'reaction' && $r['reaction']['message_id'] === 'IN-1');
        $caps = $this->act(['action' => 'capabilities', 'ticketId' => $t2['id']]);
        $this->assertTrue($caps['react']);
        $this->assertFalse($caps['delete']);
        $this->expectException(FunctionException::class);
        $this->act(['action' => 'delete', 'messageId' => $m['id']]);
    }

    public function test_messenger_usa_tag_human_agent_ate_7_dias(): void
    {
        [$t] = $this->conversation('facebook', ['page_id' => 'PAGE', 'page_access_token' => 'TOK'], ['metadata' => ['facebook_psid' => 'PSID1']], 72);
        $m = $this->agentSays($t, 'Retomando');
        $this->assertSame('sent', $m['status'], (string) $m['error_message']);
        Http::assertSent(fn (Request $r) => ($r['messaging_type'] ?? '') === 'MESSAGE_TAG' && ($r['tag'] ?? '') === 'HUMAN_AGENT');

        [$t2] = $this->conversation('facebook', ['page_id' => 'PAGE', 'page_access_token' => 'TOK'], ['metadata' => ['facebook_psid' => 'PSID2']], 24 * 8);
        $this->assertSame('failed', $this->agentSays($t2, 'Tarde demais')['status']);
    }

    public function test_telegram_e_zapi_apagam_e_editam(): void
    {
        [$t] = $this->conversation('telegram', ['bot_token' => '123:ABC'], ['metadata' => ['telegram_chat_id' => 555]], 1);
        $m = $this->agentSays($t, 'Texto errado');
        $this->assertSame('sent', $m['status'], (string) $m['error_message']);
        $res = $this->act(['action' => 'edit', 'messageId' => $m['id'], 'text' => 'Texto certo']);
        $this->assertSame('Texto certo', $res['message']['content']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/editMessageText') && $r['text'] === 'Texto certo' && (int) $r['message_id'] === 77);
        $res = $this->act(['action' => 'delete', 'messageId' => $m['id']]);
        $this->assertNotEmpty($res['message']['deleted_at']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/deleteMessage') && (int) $r['message_id'] === 77);

        [$z] = $this->conversation('zapi', ['instance_id' => 'INST', 'token' => 'TK', 'client_token' => 'CT'], ['phone' => '5511966665555'], 1);
        $m = $this->agentSays($z, 'Oi');
        $this->assertSame('sent', $m['status'], (string) $m['error_message']);
        $this->act(['action' => 'delete', 'messageId' => $m['id']]);
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_contains($r->url(), 'messageId=ZOUT1'));
    }

    public function test_recursos_especiais_zapi_telegram_e_whatsapp_oficial(): void
    {
        $rich = fn (array $t, array $r) => $this->agentSays($t, 'x', ['rich' => $r]);
        [$z] = $this->conversation('zapi', ['instance_id' => 'INST', 'token' => 'TK'], ['phone' => '5511966665555'], 1);
        foreach ([
            ['type' => 'location', 'location' => ['latitude' => 1, 'longitude' => 2]],
            ['type' => 'contact', 'contact' => ['name' => 'Ana', 'phone' => '5511900001111']],
            ['type' => 'poll', 'poll' => ['question' => 'Q?', 'options' => ['A', 'B']]],
            ['type' => 'buttons', 'message' => 'Oi', 'buttons' => [['title' => 'Sim']]],
            ['type' => 'list', 'message' => 'Menu', 'listSections' => [['rows' => [['id' => '1', 'title' => 'Um']]]]],
        ] as $r) {
            $this->assertSame('sent', $rich($z, $r)['status']);
        }
        foreach (['/send-location', '/send-contact', '/send-poll', '/send-button-list', '/send-option-list'] as $path) {
            Http::assertSent(fn (Request $r) => str_ends_with($r->url(), $path));
        }

        [$t] = $this->conversation('telegram', ['bot_token' => '123:ABC'], ['metadata' => ['telegram_chat_id' => 555]], 1);
        $this->assertSame('sent', $rich($t, ['type' => 'contact', 'contact' => ['name' => 'Ana', 'phone' => '5511900001111']])['status']);
        $this->assertSame('sent', $rich($t, ['type' => 'buttons', 'message' => 'Veja', 'buttons' => [['title' => 'Site', 'url' => 'https://loja.test']]])['status']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/sendContact'));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/sendMessage') && ($r['reply_markup']['inline_keyboard'][0][0]['url'] ?? '') === 'https://loja.test');

        [$w] = $this->conversation('whatsapp', self::WABA, ['phone' => '5511955554444'], 1);
        $this->assertSame('sent', $rich($w, ['type' => 'contact', 'contact' => ['name' => 'Ana', 'phone' => '5511900001111']])['status']);
        $this->assertSame('sent', $rich($w, ['type' => 'buttons', 'message' => 'Veja', 'buttons' => [['title' => 'Site', 'url' => 'https://loja.test']]])['status']);
        Http::assertSent(fn (Request $r) => ($r['type'] ?? '') === 'contacts' && $r['contacts'][0]['phones'][0]['wa_id'] === '5511900001111');
        Http::assertSent(fn (Request $r) => ($r['interactive']['type'] ?? '') === 'cta_url');
    }
}
