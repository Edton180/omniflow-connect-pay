<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\ChannelManage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Funções de gestão das APIs: Z-API, WhatsApp oficial, Messenger/Instagram, Telegram e Twilio. */
class ChannelManageTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        Http::fake([
            'api.z-api.io/*/phone-exists/*' => Http::response([['exists' => true, 'phone' => '5511999990000', 'lid' => '99@lid']]),
            'api.z-api.io/*/tags' => Http::response([['id' => '1', 'name' => 'Novo cliente', 'color' => 1]]),
            'api.z-api.io/*/group-metadata/*' => Http::response(['phone' => '120363-group', 'subject' => 'Equipe', 'participants' => [['phone' => '5511', 'isAdmin' => true]]]),
            'api.z-api.io/*' => Http::response(['value' => true]),
            'graph.facebook.com/*/whatsapp_business_profile*' => Http::response(['data' => [['about' => 'Oi', 'email' => 'a@b.c']]]),
            'graph.facebook.com/*/messenger_profile*' => Http::response(['result' => 'success', 'data' => []]),
            'graph.facebook.com/*' => Http::response(['success' => true, 'display_phone_number' => '+55 11', 'verified_name' => 'Loja', 'quality_rating' => 'GREEN']),
            'api.telegram.org/*/getMe' => Http::response(['ok' => true, 'result' => ['first_name' => 'Bot', 'username' => 'lojabot']]),
            'api.telegram.org/*/getMyCommands' => Http::response(['ok' => true, 'result' => [['command' => 'start', 'description' => 'Início']]]),
            'api.telegram.org/*' => Http::response(['ok' => true, 'result' => true]),
            'lookups.twilio.com/*' => Http::response(['valid' => true, 'phone_number' => '+5511999990000', 'country_code' => 'BR']),
            '*' => Http::response([]),
        ]);
    }

    private function channel(string $type, array $config, array $contact = []): array
    {
        $db = Store::system();
        $ch = $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => $type, 'type' => $type, 'status' => 'active', 'config' => $config]);
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511999990000'] + $contact);
        $t = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => $type, 'channel_id' => $ch['id'], 'status' => 'open']);

        return $t;
    }

    private function manage(array $ticket, string $action, array $args = []): array
    {
        return app(ChannelManage::class)->handle(HttpRequest::create('/', 'POST', ['action' => $action, 'ticketId' => $ticket['id'], 'args' => $args]), $this->admin)['result'];
    }

    public function test_zapi(): void
    {
        $t = $this->channel('zapi', ['instance_id' => 'I1', 'token' => 'T1']);
        $this->assertTrue($this->manage($t, 'check_number')['exists']);
        $this->manage($t, 'block');
        $this->manage($t, 'pin');
        $this->manage($t, 'clear_chat');
        $this->assertSame('Novo cliente', $this->manage($t, 'labels')['items'][0]['name']);
        $this->manage($t, 'label_add', ['label_id' => '1']);
        $this->assertSame('Equipe', $this->manage($t, 'group_info', ['group_id' => '120363-group'])['name']);
        $this->manage($t, 'group_participants', ['group_id' => '120363-group', 'op' => 'demote', 'phones' => ['5511']]);
        $this->manage($t, 'profile_update', ['status' => 'Recado']);

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/contacts/modify-blocked') && $r['action'] === 'block' && $r['phone'] === '5511999990000');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/modify-chat') && $r['action'] === 'pin');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/modify-chat') && $r['action'] === 'clear');
        Http::assertSent(fn (Request $r) => $r->method() === 'PUT' && str_ends_with($r->url(), '/chats/5511999990000/tags/1/add'));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/remove-admin') && $r['groupId'] === '120363-group');
        Http::assertSent(fn (Request $r) => $r->method() === 'PUT' && str_ends_with($r->url(), '/profile-description') && $r['value'] === 'Recado');
    }

    public function test_whatsapp_oficial(): void
    {
        $t = $this->channel('waba', ['phone_number_id' => 'PN1', 'access_token' => 'EAAG']);
        $this->assertNotContains('labels', app(ChannelManage::class)->handle(HttpRequest::create('/', 'POST', ['action' => 'capabilities', 'ticketId' => $t['id']]), $this->admin)['actions']);
        $this->manage($t, 'block');
        $p = $this->manage($t, 'profile');
        $this->assertSame('Oi', $p['status']);
        $this->assertSame('Loja', $p['name']);
        $this->manage($t, 'profile_update', ['status' => 'Novo recado', 'websites' => ['https://loja.test']]);
        $this->manage($t, 'conversational_automation', ['welcome' => true, 'prompts' => ['Ver preços'], 'commands' => [['command' => '/ajuda', 'description' => 'Ajuda']]]);

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/PN1/block_users') && $r->method() === 'POST' && $r['block_users'][0]['user'] === '5511999990000');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/PN1/whatsapp_business_profile') && $r->method() === 'POST' && $r['about'] === 'Novo recado');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/PN1/conversational_automation') && $r['commands'][0]['command_name'] === 'ajuda');
    }

    public function test_messenger_e_telegram_e_twilio(): void
    {
        $fb = $this->channel('facebook', ['page_access_token' => 'PAT', 'page_id' => 'PG1'], ['metadata' => ['facebook_psid' => 'PSID1']]);
        $this->manage($fb, 'messenger_profile', ['greeting' => 'Olá!', 'get_started' => true, 'ice_breakers' => [['question' => 'Horário?']], 'persistent_menu' => [['title' => 'Site', 'url' => 'https://loja.test']]]);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/me/messenger_profile') && $r->method() === 'POST' && $r['greeting'][0]['text'] === 'Olá!' && $r['persistent_menu'][0]['call_to_actions'][0]['type'] === 'web_url');

        $tg = $this->channel('telegram', ['bot_token' => 'BOT'], ['metadata' => ['telegram_chat_id' => '42']]);
        $p = $this->manage($tg, 'profile');
        $this->assertSame('lojabot', $p['username']);
        $this->assertSame('start', $p['commands'][0]['command']);
        $this->manage($tg, 'bot_commands', ['commands' => [['command' => '/Menu', 'description' => 'Abre o menu']]]);
        $this->manage($tg, 'profile_update', ['name' => 'Loja Bot']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/setMyCommands') && $r['commands'][0]['command'] === 'menu');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/setMyName') && $r['name'] === 'Loja Bot');

        $tw = $this->channel('twilio', ['account_sid' => 'AC1', 'auth_token' => 'X', 'whatsapp_number' => '+5511']);
        $this->assertTrue($this->manage($tw, 'check_number')['exists']);
    }

    public function test_pix_nativo_e_em_texto(): void
    {
        $contact = ['phone' => '5511999990000'];
        $pix = ['type' => 'pix', 'pix' => ['key' => '12345678000199', 'key_type' => 'cnpj', 'name' => 'Loja']];
        app(\App\Services\Channels\Drivers\ZApiDriver::class)->sendRich(['type' => 'zapi', 'config' => ['instance_id' => 'I1', 'token' => 'T1']], $contact, $pix);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send-button-pix') && $r['pixKey'] === '12345678000199' && $r['type'] === 'CNPJ' && $r['merchantName'] === 'Loja');
        $this->assertStringContainsString('Chave (CNPJ): 12345678000199', \App\Services\Channels\Drivers\Driver::richAsText($pix));
    }

    public function test_funcao_que_o_canal_nao_tem(): void
    {
        $t = $this->channel('waba', ['phone_number_id' => 'PN1', 'access_token' => 'EAAG']);
        $this->expectExceptionMessage('não oferece esta função');
        $this->manage($t, 'groups');
    }
}
