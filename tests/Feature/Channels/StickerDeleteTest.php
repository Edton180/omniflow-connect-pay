<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\MessageAction;
use App\Services\Outbound\OutboundService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Figurinha nas APIs (Z-API, WhatsApp oficial, Telegram) e "apagar para mim". */
class StickerDeleteTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync', 'app.url' => 'https://omniflow.test']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        Http::fake([
            'graph.facebook.com/*/messages' => Http::response(['messages' => [['id' => 'wamid.OUT1']]]),
            'api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 77]]),
            'api.z-api.io/*' => Http::response(['zaapId' => 'Z0', 'messageId' => 'ZOUT1']),
            '*' => Http::response(['ok' => true]),
        ]);
    }

    private function sendSticker(string $type, array $creds, array $contact): array
    {
        $db = Store::system();
        $ch = $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => $type, 'type' => $type, 'status' => 'active', 'config' => $creds]);
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente'] + $contact);
        $t = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => 'webchat', 'status' => 'open']);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => 'Oi', 'is_from_contact' => true, 'status' => 'received', 'created_at' => now()->subHour()]);

        return app(OutboundService::class)->send($db->find('channels', $ch['id']), $c, '[Figurinha]', 'https://files.test/fig.webp', 'sticker')['message'];
    }

    public function test_z_api_usa_send_sticker(): void
    {
        $m = $this->sendSticker('zapi', ['instance_id' => 'INST', 'token' => 'TOK', 'client_token' => 'CT'], ['phone' => '5511988887777']);
        $this->assertSame('sent', $m['status'], (string) ($m['error_message'] ?? ''));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send-sticker') && $r['phone'] === '5511988887777' && $r['sticker'] === 'https://files.test/fig.webp');
    }

    public function test_whatsapp_oficial_usa_tipo_sticker(): void
    {
        $m = $this->sendSticker('whatsapp', ['phone_number_id' => 'PHONE1', 'access_token' => 'EAAG'], ['phone' => '5511988887777']);
        $this->assertSame('sent', $m['status'], (string) ($m['error_message'] ?? ''));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/PHONE1/messages') && ($r['type'] ?? '') === 'sticker' && $r['sticker']['link'] === 'https://files.test/fig.webp' && ! isset($r['sticker']['caption']));
    }

    public function test_telegram_usa_send_sticker(): void
    {
        $m = $this->sendSticker('telegram', ['bot_token' => '123:ABC'], ['metadata' => ['telegram_chat_id' => 99887766]]);
        $this->assertSame('sent', $m['status'], (string) ($m['error_message'] ?? ''));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/bot123:ABC/sendSticker'));
    }

    public function test_apagar_para_mim_fica_so_no_omniflow(): void
    {
        $db = Store::system();
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente', 'phone' => '5511988887777']);
        $t = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => 'zapi', 'status' => 'open']);
        $m = $db->insert('messages', ['ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => 'Recebida', 'is_from_contact' => true, 'status' => 'received', 'external_message_id' => 'IN1']);
        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$this->tenant];
        Http::fake();

        app(MessageAction::class)->handle(HttpRequest::create('/', 'POST', ['action' => 'delete_local', 'messageId' => $m['id']]), $v);
        $row = $db->find('messages', $m['id']);
        $this->assertNotNull($row['deleted_at']);
        $this->assertSame('me', $row['payload']['deleted_scope']);
        Http::assertNothingSent();
    }
}
