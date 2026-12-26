<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Calls;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Calls\CallService;
use App\Services\Channels\Drivers\WabaDriver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

/**
 * Ligações pelo WhatsApp oficial (Calling API): a Meta é simulada e os eventos chegam pelo
 * webhook "calls" do canal, como na produção.
 */
class MetaCallsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $agent;

    private array $channel;

    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->agent = new Viewer(Schema::newId());
        $this->agent->tenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $this->agent->id, 'name' => 'Ana', 'email' => 'ana@empresa.test', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->agent->id, 'tenant_id' => $this->tenant, 'full_name' => 'Ana']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $this->agent->id, 'tenant_id' => $this->tenant, 'role' => 'agent', 'created_at' => now()]);
        $this->channel = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'connected',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'calls_enabled' => true, 'calls_record' => true, 'calls_transcribe' => true]]);

        Http::fake(function ($request) {
            $url = $request->url();
            $this->sent[] = [$request->method(), $url, $request->data()];
            if (str_contains($url, '/PN1/calls')) {
                return Http::response(($request->data()['action'] ?? '') === 'connect' ? ['messaging_product' => 'whatsapp', 'calls' => [['id' => 'wacid.OUT1']]] : ['success' => true]);
            }
            if (str_contains($url, '/PN1/call_permissions')) {
                return Http::response(['permission' => ['status' => 'temporary', 'expiration_time' => 1767225600],
                    'actions' => [['action_name' => 'send_call_permission_request', 'can_perform_action' => false], ['action_name' => 'start_call', 'can_perform_action' => true]]]);
            }
            if (str_contains($url, '/PN1/messages')) {
                return Http::response(['messages' => [['id' => 'wamid.PERM']]]);
            }
            if (str_contains($url, '/PN1/settings')) {
                return Http::response(['success' => true]);
            }
            if (preg_match('#/v\d+\.\d+/(MEDIA_[A-Z]+)$#', $url, $m)) {
                return Http::response(['url' => 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid='.$m[1]]);
            }
            if (str_contains($url, 'lookaside.fbsbx.com') && str_contains($url, 'MEDIA_TR')) {
                return Http::response(['metadata' => ['call_id' => 'wacid.IN1'], 'transcript' => ['segments' => [
                    ['speaker' => 'USER', 'text' => 'Oi, quero saber do meu pedido', 'start' => 0.4],
                    ['speaker' => 'BUSINESS', 'text' => 'Claro, me passa o número', 'start' => 3.1],
                ]]]);
            }
            if (str_contains($url, 'lookaside.fbsbx.com')) {
                return Http::response('OggS-audio', 200, ['Content-Type' => 'audio/ogg']);
            }

            return Http::response([], 404);
        });
    }

    private function webhook(array $value): void
    {
        $req = Request::create('/', 'POST', ['entry' => [['changes' => [['field' => 'calls', 'value' => ['messaging_product' => 'whatsapp', 'metadata' => ['phone_number_id' => 'PN1']] + $value]]]]]);
        app(WabaDriver::class)->parseWebhook($req, $this->channel);
    }

    private function graph(string $part): array
    {
        return array_values(array_filter($this->sent, fn ($s) => str_contains($s[1], $part)));
    }

    public function test_ligacao_recebida_atendida_no_navegador_com_gravacao_e_transcricao(): void
    {
        $this->webhook(['contacts' => [['wa_id' => '5511999990000', 'profile' => ['name' => 'Bia']]], 'calls' => [[
            'id' => 'wacid.IN1', 'from' => '5511999990000', 'to' => '5511888880000', 'event' => 'connect', 'direction' => 'USER_INITIATED',
            'timestamp' => (string) time(), 'session' => ['sdp_type' => 'offer', 'sdp' => "v=0\r\noferta-meta"]]]]);

        $call = Store::system()->first('calls', ['external_call_id' => 'wacid.IN1']);
        $this->assertSame(['ringing', 'inbound', 'meta', "v=0\r\noferta-meta"], [$call['status'], $call['direction'], $call['provider'], $call['remote_sdp']]);
        $this->assertNotNull($call['contact_id'], 'contato criado pelo telefone');
        Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $call['contact_id'], 'channel_id' => $this->channel['id'], 'channel' => 'waba', 'status' => 'open', 'priority' => 'medium']);

        $res = app(CallService::class)->answer($this->agent, $call, "v=0\r\nresposta-navegador");
        $this->assertSame('connected', $res['call']['status']);
        $accept = $this->graph('/PN1/calls')[0][2];
        $this->assertSame('accept', $accept['action']);
        $this->assertSame("v=0\r\nresposta-navegador", $accept['session']['sdp']);
        $this->assertSame('ENABLED', $accept['recording']['status']);
        $this->assertSame('pt_BR', $accept['recording']['announcement_language']);
        $this->assertSame('ENABLED', $accept['transcription']['status']);

        $start = time() - 65;
        $this->webhook(['calls' => [['id' => 'wacid.IN1', 'event' => 'terminate', 'status' => 'COMPLETED', 'start_time' => (string) $start, 'end_time' => (string) ($start + 65), 'duration' => 65]]]);
        $call = Store::system()->find('calls', $call['id']);
        $this->assertSame(['ended', 65], [$call['status'], (int) $call['duration_seconds']]);
        $msg = DB::table('messages')->where('external_message_id', 'call:wacid.IN1')->first();
        $this->assertNotNull($msg, 'ligação aparece na conversa');
        $this->assertStringContainsString('01:05', $msg->content);

        $this->webhook(['calls' => [['id' => 'wacid.IN1', 'event' => 'call_recording_available', 'call_recording' => ['type' => 'audio', 'audio' => ['id' => 'MEDIA_REC', 'mime_type' => 'audio/ogg', 'sha256' => 'x']]]]]);
        $this->webhook(['calls' => [['id' => 'wacid.IN1', 'event' => 'call_transcription_available', 'call_transcript' => ['document' => ['id' => 'MEDIA_TR', 'mime_type' => 'application/json', 'sha256' => 'y']]]]]);
        $call = Store::system()->find('calls', $call['id']);
        $this->assertNotEmpty($call['recording_url']);
        $this->assertEquals([['speaker' => 'contact', 'text' => 'Oi, quero saber do meu pedido', 'start' => 0.4], ['speaker' => 'agent', 'text' => 'Claro, me passa o número', 'start' => 3.1]], $call['transcript']);
    }

    public function test_ligacao_recebida_que_ninguem_atende_vira_perdida(): void
    {
        $this->webhook(['calls' => [['id' => 'wacid.IN2', 'from' => '5511977770000', 'event' => 'connect', 'direction' => 'USER_INITIATED', 'session' => ['sdp_type' => 'offer', 'sdp' => 'v=0']]]]);
        $this->webhook(['calls' => [['id' => 'wacid.IN2', 'event' => 'terminate', 'status' => 'COMPLETED']]]);

        $this->assertSame('missed', Store::system()->first('calls', ['external_call_id' => 'wacid.IN2'])['status']);
        $this->assertTrue(DB::table('tickets')->where('tenant_id', $this->tenant)->where('status', 'open')->exists(), 'perdida abre atendimento para retornar');
    }

    public function test_atendente_liga_e_a_resposta_da_meta_chega_pelo_webhook(): void
    {
        $res = app(CallService::class)->start($this->agent, $this->channel, '5511966660000', false, "v=0\r\noferta-navegador");
        $this->assertSame('', $res['sdp']);
        $call = $res['call'];
        $this->assertSame(['wacid.OUT1', 'outbound', 'meta', $this->agent->id], [$call['external_call_id'], $call['direction'], $call['provider'], $call['user_id']]);
        $connect = $this->graph('/PN1/calls')[0][2];
        $this->assertSame(['connect', '5511966660000', 'offer'], [$connect['action'], $connect['to'], $connect['session']['sdp_type']]);

        $this->webhook(['calls' => [['id' => 'wacid.OUT1', 'to' => '5511966660000', 'event' => 'connect', 'direction' => 'BUSINESS_INITIATED', 'session' => ['sdp_type' => 'answer', 'sdp' => "v=0\r\nresposta-meta"]]],
            'statuses' => [['id' => 'wacid.OUT1', 'type' => 'call', 'status' => 'RINGING', 'timestamp' => (string) time()]]]);
        $this->assertSame("v=0\r\nresposta-meta", Store::system()->find('calls', $call['id'])['remote_sdp']);

        $this->webhook(['statuses' => [['id' => 'wacid.OUT1', 'type' => 'call', 'status' => 'ACCEPTED', 'timestamp' => (string) time()]]]);
        $this->assertSame('connected', Store::system()->find('calls', $call['id'])['status']);

        app(CallService::class)->hangup($this->agent, Store::system()->find('calls', $call['id']));
        $this->assertSame('terminate', $this->graph('/PN1/calls')[1][2]['action']);
        $this->assertSame('ended', Store::system()->find('calls', $call['id'])['status']);
    }

    public function test_transferir_e_video_nao_valem_na_api_oficial(): void
    {
        $call = app(CallService::class)->start($this->agent, $this->channel, '5511966660000', false, 'v=0')['call'];
        $call = Store::system()->update('calls', $call['id'], ['status' => 'connected']);
        foreach ([fn () => app(CallService::class)->camera($this->agent, $call, true), fn () => app(CallService::class)->requestTransfer($this->agent, $call, Schema::newId())] as $fn) {
            try {
                $fn();
                $this->fail('deveria recusar');
            } catch (HttpException $e) {
                $this->assertSame(422, $e->getStatusCode());
            }
        }
        $muted = app(CallService::class)->mute($this->agent, $call, true);
        $this->assertTrue((bool) $muted['muted'], 'mudo é só no navegador');
    }

    public function test_pede_permissao_e_le_a_resposta_do_contato(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Caio', 'phone' => '5511955550000']);
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'channel_id' => $this->channel['id'], 'channel' => 'waba', 'status' => 'open', 'priority' => 'medium']);

        app(CallService::class)->requestPermission($this->agent, $this->channel, $contact, $ticket['id']);
        $msg = $this->graph('/PN1/messages')[0][2];
        $this->assertSame(['interactive', 'call_permission_request', '5511955550000'], [$msg['type'], $msg['interactive']['type'], $msg['to']]);
        $this->assertTrue(DB::table('messages')->where('ticket_id', $ticket['id'])->where('external_message_id', 'wamid.PERM')->exists());

        $p = app(CallService::class)->permission($this->channel, $contact);
        $this->assertSame(['temporary', true, false], [$p['status'], $p['can_call'], $p['can_request']]);

        $req = Request::create('/', 'POST', ['entry' => [['changes' => [['field' => 'messages', 'value' => ['metadata' => ['phone_number_id' => 'PN1'],
            'messages' => [['id' => 'wamid.R1', 'from' => '5511955550000', 'type' => 'interactive', 'interactive' => ['type' => 'call_permission_reply',
                'call_permission_reply' => ['response' => 'accept', 'is_permanent' => true, 'response_source' => 'user_action']]]]]]]]]]);
        $r = app(WabaDriver::class)->parseWebhook($req, $this->channel);
        $this->assertSame('📞 Permitiu receber ligações (sempre)', $r->messages[0]->text);
    }

    public function test_configuracao_liga_na_meta_com_horario_do_canal(): void
    {
        Store::system()->update('channels', $this->channel['id'], ['business_hours' => ['enabled' => true, 'timezone' => 'America/Sao_Paulo',
            'monday' => ['enabled' => true, 'start' => '08:00', 'end' => '18:00'], 'sunday' => ['enabled' => false]]]);
        $ch = app(CallService::class)->saveMetaSettings($this->channel, ['calls_enabled' => true, 'calls_hide_icon' => true, 'calls_hours' => true]);

        $calling = $this->graph('/PN1/settings')[0][2]['calling'];
        $this->assertSame(['ENABLED', 'DISABLE_ALL'], [$calling['status'], $calling['call_icon_visibility']]);
        $this->assertSame([['day_of_week' => 'MONDAY', 'open_time' => '0800', 'close_time' => '1800']], $calling['call_hours']['weekly_operating_hours']);
        $this->assertTrue($ch['config']['calls_hide_icon']);
        $this->assertSame('EAAG', $ch['config']['access_token'], 'não perde o resto da configuração');
    }
}
