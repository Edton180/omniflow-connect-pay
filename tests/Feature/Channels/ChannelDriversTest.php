<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelWebhooks;
use App\Services\Outbound\OutboundService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Cada canal envia (texto e mídia) e recebe mensagens nos formatos oficiais das APIs:
 * WhatsApp Cloud API, Telegram Bot API, Twilio, Z-API, Evolution API v2, Messenger e Instagram.
 * As APIs são simuladas com Http::fake.
 */
class ChannelDriversTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync', 'app.url' => 'https://omniflow.test']);
        Storage::fake('public');
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        Http::fake([
            'graph.facebook.com/*/messages' => fn (Request $r) => Http::response(str_contains($r->url(), 'PHONE1') ? ['messages' => [['id' => 'wamid.OUT1']]] : ['recipient_id' => 'x', 'message_id' => 'm_OUT1']),
            'api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 77]]),
            'api.twilio.com/*' => Http::response(['sid' => 'SMOUT1', 'status' => 'queued'], 201),
            'api.z-api.io/*' => Http::response(['zaapId' => 'Z0', 'messageId' => 'ZOUT1']),
            'evolution.test/*' => Http::response(['key' => ['id' => 'EVOUT1', 'remoteJid' => '5511988887777@s.whatsapp.net']]),
            'files.test/*' => Http::response('PNGDATA', 200, ['Content-Type' => 'image/png']),
            '*' => Http::response(['ok' => true]),
        ]);
    }

    private function channel(string $type, array $creds, array $config = []): array
    {
        // como a tela de canais: os dados de acesso vão na configuração do canal
        $channel = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => $type, 'type' => $type, 'status' => 'active', 'config' => $config + $creds]);

        return Store::system()->find('channels', $channel['id']);
    }

    private function contact(array $values): array
    {
        return Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente'] + $values);
    }

    /** Envia texto e imagem pela conversa e confere a chamada à API. */
    private function assertSends(array $channel, array $contact, callable $textCheck, callable $mediaCheck): void
    {
        $out = app(OutboundService::class);
        $msg = $out->send($channel, $contact, 'Olá do OmniFlow')['message'];
        $this->assertSame('sent', $msg['status'], (string) ($msg['error_message'] ?? ''));
        $this->assertNotEmpty($msg['external_message_id']);
        Http::assertSent($textCheck);

        $media = $out->send($channel, $contact, 'Foto', 'https://files.test/foto.png', 'image')['message'];
        $this->assertSame('sent', $media['status'], (string) ($media['error_message'] ?? ''));
        Http::assertSent($mediaCheck);
    }

    private function webhook(array $channel, array|string $payload, array $headers = [], bool $form = false)
    {
        $url = parse_url(ChannelWebhooks::url(Store::system()->find('channels', $channel['id'])), PHP_URL_PATH);

        return $form ? $this->withHeaders($headers)->post($url, $payload) : $this->postJson($url, $payload, $headers);
    }

    private function assertInbound(string $text): array
    {
        $msg = DB::table('messages')->where('content', $text)->where('is_from_contact', true)->first();
        $this->assertNotNull($msg, "Mensagem recebida \"{$text}\" não foi gravada");
        $ticket = DB::table('tickets')->where('id', $msg->ticket_id)->first();
        $this->assertSame($this->tenant, $ticket->tenant_id);

        return (array) DB::table('contacts')->where('id', $ticket->contact_id)->first();
    }

    public function test_whatsapp_cloud_api(): void
    {
        $ch = $this->channel('whatsapp', ['phone_number_id' => 'PHONE1', 'access_token' => 'EAAG', 'verify_token' => 'vt']);
        $this->assertSends($ch, $this->contact(['phone' => '5511988887777']),
            fn (Request $r) => str_ends_with($r->url(), '/v21.0/PHONE1/messages') && $r['messaging_product'] === 'whatsapp' && $r['to'] === '5511988887777' && $r['text']['body'] === 'Olá do OmniFlow' && $r->hasHeader('Authorization', 'Bearer EAAG'),
            fn (Request $r) => str_ends_with($r->url(), '/PHONE1/messages') && ($r['type'] ?? '') === 'image' && $r['image']['link'] === 'https://files.test/foto.png');

        // verificação do webhook pela Meta
        $this->get(parse_url(ChannelWebhooks::url($ch), PHP_URL_PATH).'?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42')->assertOk()->assertSee('42');

        $this->webhook($ch, ['object' => 'whatsapp_business_account', 'entry' => [['id' => 'WABA', 'changes' => [['field' => 'messages', 'value' => [
            'messaging_product' => 'whatsapp', 'metadata' => ['phone_number_id' => 'PHONE1'],
            'contacts' => [['profile' => ['name' => 'Maria'], 'wa_id' => '5511977776666']],
            'messages' => [['from' => '5511977776666', 'id' => 'wamid.IN1', 'timestamp' => '1730000000', 'type' => 'text', 'text' => ['body' => 'Quero comprar']]],
        ]]]]]])->assertOk();
        $c = $this->assertInbound('Quero comprar');
        $this->assertSame('5511977776666', $c['phone']);
        $this->assertSame('Maria', $c['name']);
    }

    public function test_telegram(): void
    {
        $ch = $this->channel('telegram', ['bot_token' => '123:ABC']);
        // o webhook é cadastrado sozinho no Telegram, com o segredo do canal
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/bot123:ABC/setWebhook') && str_contains((string) $r['url'], '/api/webhooks/canais/'.$ch['id'].'/') && ! empty($r['secret_token']));
        $this->assertSends($ch, $this->contact(['metadata' => ['telegram_chat_id' => 99887766]]),
            fn (Request $r) => str_ends_with($r->url(), '/bot123:ABC/sendMessage') && (string) $r['chat_id'] === '99887766' && $r['text'] === 'Olá do OmniFlow',
            fn (Request $r) => str_ends_with($r->url(), '/bot123:ABC/sendPhoto'));

        $this->webhook($ch, ['update_id' => 1, 'message' => ['message_id' => 5, 'date' => 1730000000, 'text' => 'Oi bot',
            'chat' => ['id' => 55443322, 'type' => 'private', 'first_name' => 'João'], 'from' => ['id' => 55443322, 'is_bot' => false, 'first_name' => 'João']]],
            ['X-Telegram-Bot-Api-Secret-Token' => ChannelCredentials::get(Store::system()->find('channels', $ch['id']))['webhook_secret']])->assertOk();
        $c = $this->assertInbound('Oi bot');
        $this->assertStringContainsString('55443322', (string) $c['metadata']);

        $this->webhook($ch, ['message' => ['message_id' => 6, 'text' => 'x', 'chat' => ['id' => 1]]], ['X-Telegram-Bot-Api-Secret-Token' => 'errado'])->assertStatus(401);
    }

    public function test_twilio_whatsapp(): void
    {
        $ch = $this->channel('twilio', ['account_sid' => 'AC1', 'auth_token' => 'tok', 'whatsapp_number' => '+14155238886']);
        $this->assertSends($ch, $this->contact(['phone' => '5511988887777']),
            fn (Request $r) => str_ends_with($r->url(), '/Accounts/AC1/Messages.json') && $r['To'] === 'whatsapp:+5511988887777' && $r['From'] === 'whatsapp:+14155238886' && $r['Body'] === 'Olá do OmniFlow',
            fn (Request $r) => str_ends_with($r->url(), '/Messages.json') && ($r['MediaUrl'] ?? '') !== '');

        $this->webhook($ch, ['MessageSid' => 'SMIN1', 'AccountSid' => 'AC1', 'From' => 'whatsapp:+5511966665555', 'To' => 'whatsapp:+14155238886', 'Body' => 'Olá Twilio', 'NumMedia' => '0', 'ProfileName' => 'Paula'], [], true)->assertSuccessful();
        $this->assertSame('5511966665555', $this->assertInbound('Olá Twilio')['phone']);
    }

    public function test_z_api(): void
    {
        $ch = $this->channel('zapi', ['instance_id' => 'INST', 'token' => 'TOK', 'client_token' => 'CT']);
        $this->assertSends($ch, $this->contact(['phone' => '5511988887777']),
            fn (Request $r) => str_ends_with($r->url(), '/instances/INST/token/TOK/send-text') && $r['phone'] === '5511988887777' && $r['message'] === 'Olá do OmniFlow' && $r->hasHeader('Client-Token', 'CT'),
            fn (Request $r) => str_ends_with($r->url(), '/send-image') && $r['image'] === 'https://files.test/foto.png');

        $this->webhook($ch, ['type' => 'ReceivedCallback', 'instanceId' => 'INST', 'messageId' => 'ZIN1', 'phone' => '5511955554444', 'fromMe' => false, 'momment' => 1730000000000, 'chatName' => 'Carla', 'senderName' => 'Carla', 'isGroup' => false, 'text' => ['message' => 'Olá Z-API']])->assertOk();
        $this->assertSame('5511955554444', $this->assertInbound('Olá Z-API')['phone']);
    }

    public function test_evolution_api(): void
    {
        $ch = $this->channel('evolution', ['server_url' => 'https://evolution.test', 'api_key' => 'KEY', 'instance_name' => 'loja']);
        $this->assertSends($ch, $this->contact(['phone' => '5511988887777']),
            fn (Request $r) => str_ends_with($r->url(), '/message/sendText/loja') && $r['number'] === '5511988887777' && $r['text'] === 'Olá do OmniFlow' && $r->hasHeader('apikey', 'KEY'),
            fn (Request $r) => str_ends_with($r->url(), '/message/sendMedia/loja') && $r['mediatype'] === 'image');

        $this->webhook($ch, ['event' => 'messages.upsert', 'instance' => 'loja', 'apikey' => 'KEY', 'data' => [
            'key' => ['remoteJid' => '5511944443333@s.whatsapp.net', 'fromMe' => false, 'id' => 'EVIN1'],
            'pushName' => 'Diego', 'message' => ['conversation' => 'Olá Evolution'], 'messageType' => 'conversation', 'messageTimestamp' => 1730000000,
        ]])->assertOk();
        $this->assertSame('5511944443333', $this->assertInbound('Olá Evolution')['phone']);
    }

    public function test_facebook_messenger_e_instagram(): void
    {
        $fb = $this->channel('facebook', ['page_id' => 'PAGE1', 'page_access_token' => 'PAT']);
        $this->assertSends($fb, $this->contact(['metadata' => ['facebook_psid' => 'PSID1']]),
            fn (Request $r) => str_ends_with($r->url(), '/PAGE1/messages') && $r['recipient']['id'] === 'PSID1' && $r['message']['text'] === 'Olá do OmniFlow',
            fn (Request $r) => str_ends_with($r->url(), '/PAGE1/messages') && ($r['message']['attachment']['type'] ?? '') === 'image');
        $this->webhook($fb, ['object' => 'page', 'entry' => [['id' => 'PAGE1', 'time' => 1730000000, 'messaging' => [[
            'sender' => ['id' => 'PSID2'], 'recipient' => ['id' => 'PAGE1'], 'timestamp' => 1730000000, 'message' => ['mid' => 'm_IN1', 'text' => 'Olá Messenger'],
        ]]]]])->assertOk();
        $this->assertStringContainsString('PSID2', (string) $this->assertInbound('Olá Messenger')['metadata']);

        $ig = $this->channel('instagram', ['instagram_account_id' => 'IG1', 'page_access_token' => 'PAT']);
        $this->assertSends($ig, $this->contact(['metadata' => ['instagram_id' => 'IGSID1']]),
            fn (Request $r) => str_ends_with($r->url(), '/IG1/messages') && $r['recipient']['id'] === 'IGSID1',
            fn (Request $r) => str_ends_with($r->url(), '/IG1/messages') && ($r['message']['attachment']['type'] ?? '') === 'image');
        $this->webhook($ig, ['object' => 'instagram', 'entry' => [['id' => 'IG1', 'time' => 1730000000, 'messaging' => [[
            'sender' => ['id' => 'IGSID2'], 'recipient' => ['id' => 'IG1'], 'timestamp' => 1730000000, 'message' => ['mid' => 'ig_IN1', 'text' => 'Olá Instagram'],
        ]]]]])->assertOk();
        $this->assertStringContainsString('IGSID2', (string) $this->assertInbound('Olá Instagram')['metadata']);
    }

    public function test_segredo_errado_e_recusado(): void
    {
        $ch = $this->channel('telegram', ['bot_token' => '1:A']);
        $this->postJson('/api/webhooks/canais/'.$ch['id'].'/errado', ['message' => []])->assertNotFound();
    }
}
