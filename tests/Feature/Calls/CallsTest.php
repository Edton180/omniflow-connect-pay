<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Calls;

use App\Data\Schema;
use App\Data\Store;
use App\Models\User;
use App\Services\Channels\ChannelCredentials;
use App\Services\WhatsappBob\WhatsappBobProvisioner;
use App\Services\WhatsappBob\WhatsappBobService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\Feature\EvolutionGo\EvolutionGoTestCase;

/**
 * Chamadas de voz e vídeo pelo navegador: a BOB é simulada (rotas /call/*) e os eventos chegam
 * pelo webhook do canal, como na produção.
 */
class CallsTest extends EvolutionGoTestCase
{
    private string $tenantId;

    private string $admin;

    private string $ana;

    private string $bruno;

    private array $channel;

    /** Pedidos às rotas /call/* da BOB simulada. */
    private array $bobCalls = [];

    private int $seq = 0;

    protected function setUp(): void
    {
        parent::setUp();
        config(['evolution-go.enabled' => false, 'whatsapp-bob.enabled' => true, 'whatsapp-bob.url' => self::URL,
            'whatsapp-bob.api_key' => self::KEY, 'whatsapp-bob.webhook_base_url' => '']);

        // Rotas de chamadas da BOB (antes da API simulada da instância)
        Http::fake(function ($request) {
            $path = parse_url($request->url(), PHP_URL_PATH);
            if (parse_url($request->url(), PHP_URL_HOST) === 'api.openai.com') {
                $this->spoken[] = $request->data();

                return Http::response('ID3-audio-falado', 200, ['Content-Type' => 'audio/mpeg']);
            }
            if (parse_url($request->url(), PHP_URL_HOST) === 'api.groq.com') {
                // Transcrição de cada lado da ligação gravada (contato, depois atendente)
                $this->transcribed[] = $request;

                return Http::response(array_shift($this->groq) ?? ['text' => '']);
            }
            if (str_starts_with($path, '/call/recording/') && $request->method() === 'GET') {
                $this->bobCalls[] = ['GET '.$path, []];

                return $this->recording === null ? Http::response(['error' => 'a chamada não tem gravação'], 404) : Http::response($this->recording, 200, ['Content-Type' => 'audio/wav']);
            }
            if (! str_starts_with($path, '/call/') && ! preg_match('#^/instance/[^/]+/webhook$#', $path)) {
                return null;
            }
            $body = $request->data();
            $this->bobCalls[] = [$path, $body];
            if (($body['sdp'] ?? '') === 'quebrada') {
                return Http::response(['error' => 'oferta SDP inválida', 'message' => 'oferta SDP inválida'], 400);
            }

            return match ($path) {
                '/call/settings' => Http::response(['message' => 'success', 'data' => ['enabled' => (bool) ($body['enabled'] ?? true), 'active' => true, 'reconnected' => true]]),
                '/call/ice-servers' => Http::response(['message' => 'success', 'data' => ['iceServers' => [['urls' => ['stun:stun.exemplo:3478']], ['urls' => ['turn:turn.exemplo:3478'], 'username' => '1:x', 'credential' => 'temp']]]]),
                '/call/test' => Http::response(['message' => 'success', 'data' => ['type' => 'answer', 'sdp' => "v=0\r\nteste-bob"]]),
                '/call/answer', '/call/transfer' => Http::response(['message' => 'success', 'data' => ['type' => 'answer', 'sdp' => "v=0\r\nresposta-bob", 'call' => ['callId' => $body['callId'], 'status' => 'connected']]]),
                '/call/start' => Http::response(['message' => 'success', 'data' => ['type' => 'answer', 'sdp' => "v=0\r\nresposta-bob",
                    'call' => ['callId' => 'OUT'.(++$this->seq), 'number' => $body['number'], 'fromMe' => true, 'isVideo' => $body['video'], 'status' => 'ringing', 'startedAt' => time()]]]),
                default => Http::response(['message' => 'success', 'data' => ['ok' => true]]),
            };
        });
        $this->fakeApi(loggedIn: true);

        $this->tenantId = $this->tenant();
        DB::table('tenants')->where('id', $this->tenantId)->update(['is_active' => true, 'subscription_status' => 'active', 'expiry_date' => now()->utc()->addDays(30)->format('Y-m-d H:i:s.u')]);
        $this->admin = $this->user('adm@teste.dev', 'tenant_admin', 'Admin');
        $this->ana = $this->user('ana@teste.dev', 'agent', 'Ana');
        $this->bruno = $this->user('bruno@teste.dev', 'agent', 'Bruno');
        app(WhatsappBobProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'whatsapp_bob']);
        // Canal novo já nasce com as chamadas ligadas (ver o teste abaixo). Os demais testes partem
        // de um canal com as chamadas desligadas, para conferir o botão de ligar.
        $this->bornWith = [$this->channel['config']['calls_enabled'] ?? null, collect($this->bobCalls)->firstWhere(0, '/call/settings')[1] ?? null];
        $this->channel = app(WhatsappBobService::class)->mergeConfig($this->channel, ['calls_enabled' => false]);
        $this->bobCalls = [];
    }

    private array $bornWith = [];

    private ?string $recording = null;

    private array $spoken = [];

    /** Menu de voz da empresa com saudação, indisponível e mensagem na conversa; ligado no canal. */
    private function menu(bool $unavailableAudio = true): array
    {
        [, $greeting] = \App\Support\MediaStorage::put('ticket-media', $this->tenantId, 'ID3-saudacao', 'audio/mpeg', 'saudacao.mp3');
        [, $unavailable] = \App\Support\MediaStorage::put('ticket-media', $this->tenantId, 'ID3-indisponivel', 'audio/mpeg', 'indisponivel.mp3');
        $menu = Store::system()->insert('call_menus', ['tenant_id' => $this->tenantId, 'name' => 'Suporte', 'greeting_text' => 'Olá, já vamos atender',
            'greeting_audio_url' => $greeting, 'unavailable_audio_url' => $unavailableAudio ? $unavailable : null, 'wait_seconds' => 30,
            'chat_message' => 'Não conseguimos atender. Responda aqui: 1 - Vendas, 2 - Suporte.']);
        $url = '/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls';
        $this->as($this->ana)->putJson($url, ['menu_id' => $menu['id']])->assertForbidden();
        $this->as($this->admin)->putJson($url, ['menu_id' => $menu['id']])->assertOk()->assertJson(['menu_id' => $menu['id']]);
        $this->as($this->admin)->getJson($url)->assertJson(['menu_id' => $menu['id']]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);

        return $menu;
    }

    private function online(string $userId): void
    {
        DB::table('user_presence')->insert(['user_id' => $userId, 'tenant_id' => $this->tenantId, 'is_online' => true, 'status' => 'online', 'last_seen' => now()]);
    }

    private function plays(): array
    {
        return array_values(array_map(fn ($c) => $c[1], array_filter($this->bobCalls, fn ($c) => $c[0] === '/call/play')));
    }

    public function test_menu_de_voz_toca_a_saudacao_e_sem_atendente_encerra_com_mensagem_na_conversa(): void
    {
        $this->enable();
        $this->menu();
        $this->online($this->ana);
        $call = $this->ringing('MENU1');

        $plays = $this->plays();
        $this->assertCount(1, $plays);
        $this->assertSame(['MENU1', false], [$plays[0]['callId'], $plays[0]['hangup']]);
        $this->assertSame('data:audio/mpeg;base64,'.base64_encode('ID3-saudacao'), $plays[0]['audio']);
        $this->assertSame('greeting', Store::system()->find('calls', $call['id'])['menu_state']);
        $this->assertSame('ringing', Store::system()->find('calls', $call['id'])['status']);

        // Passou o tempo de espera sem ninguém atender
        app(\App\Services\Calls\CallMenus::class)->timeout($call['id']);
        $plays = $this->plays();
        $this->assertTrue($plays[1]['hangup']);
        $this->assertSame('data:audio/mpeg;base64,'.base64_encode('ID3-indisponivel'), $plays[1]['audio']);
        $this->event('CallEnded', ['callId' => 'MENU1', 'status' => 'missed', 'fromMe' => false]);

        $call = Store::system()->find('calls', $call['id']);
        $this->assertSame(['missed', 'unavailable'], [$call['status'], $call['menu_state']]);
        $reply = DB::table('messages')->where('ticket_id', $call['ticket_id'])->where('is_from_contact', false)->first();
        $this->assertSame('Não conseguimos atender. Responda aqui: 1 - Vendas, 2 - Suporte.', $reply->content);
        // Evento repetido não manda de novo
        $this->event('CallEnded', ['callId' => 'MENU1', 'status' => 'ended']);
        $this->assertSame(1, DB::table('messages')->where('ticket_id', $call['ticket_id'])->where('is_from_contact', false)->count());
    }

    public function test_menu_de_voz_atendido_nao_desliga_e_fora_do_horario_ja_avisa(): void
    {
        $this->enable();
        $this->menu(unavailableAudio: false);
        $this->online($this->ana);
        $call = $this->ringing('MENU2');
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertOk();
        app(\App\Services\Calls\CallMenus::class)->timeout($call['id']);
        $this->assertCount(1, $this->plays());

        // Ninguém on-line: sem áudio de indisponível a ligação é recusada na hora
        DB::table('user_presence')->update(['is_online' => false]);
        $this->bobCalls = [];
        $this->ringing('MENU3');
        $this->assertSame([], $this->plays());
        $this->assertContains(['/call/reject', ['callId' => 'MENU3']], $this->bobCalls);
        $this->assertSame('unavailable', Store::system()->first('calls', ['external_call_id' => 'MENU3'])['menu_state']);

        // Sem menu no canal nada muda
        $this->as($this->admin)->putJson('/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls', ['menu_id' => null])->assertOk()->assertJson(['menu_id' => null]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        $this->bobCalls = [];
        $this->ringing('MENU4');
        $this->assertSame([], array_filter($this->bobCalls, fn ($c) => in_array($c[0], ['/call/play', '/call/reject'], true)));
    }

    public function test_audio_do_menu_criado_com_ia_pela_chave_da_empresa(): void
    {
        $this->as($this->admin)->postJson('/api/calls/menus/speech', ['text' => 'Olá!'])->assertStatus(422)->assertJsonFragment(['message' => 'Para criar o áudio com IA, cadastre uma chave da OpenAI em Configurações › IA. Ou envie um arquivo de áudio.']);
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenantId, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        $this->as($this->ana)->postJson('/api/calls/menus/speech', ['text' => 'Olá!'])->assertForbidden();
        $url = $this->as($this->admin)->postJson('/api/calls/menus/speech', ['text' => 'Olá! Já vamos atender.', 'voice' => 'sage'])->assertOk()->json('url');
        $this->assertStringEndsWith('.mp3', $url);
        $this->assertSame(['gpt-4o-mini-tts', 'sage', 'Olá! Já vamos atender.', 'mp3'], [$this->spoken[0]['model'], $this->spoken[0]['voice'], $this->spoken[0]['input'], $this->spoken[0]['response_format']]);
        $this->assertSame('ID3-audio-falado', \App\Support\MediaStorage::disk()->get(\App\Support\MediaStorage::localPath($url)));
    }

    private array $groq = [];

    private array $transcribed = [];

    /** WAV estéreo de 16 kHz: $left e $right dizem em quais segundos cada lado fala. */
    private static function stereo(int $seconds, array $left, array $right): string
    {
        $pcm = '';
        for ($i = 0; $i < $seconds * 16000; $i++) {
            $sec = intdiv($i, 16000);
            $pcm .= pack('vv', in_array($sec, $left, true) ? 8000 : 0, in_array($sec, $right, true) ? 8000 : 0);
        }

        return 'RIFF'.pack('V', 36 + strlen($pcm)).'WAVEfmt '.pack('VvvVVvv', 16, 1, 2, 16000, 64000, 4, 16).'data'.pack('V', strlen($pcm)).$pcm;
    }

    public function test_ligacao_gravada_pela_bob_vem_para_o_sistema_e_e_transcrita_por_lado(): void
    {
        $this->enable();
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenantId, 'provider' => 'groq', 'api_key_encrypted' => 'gsk-empresa', 'is_active' => true]);
        $url = '/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls';
        $this->as($this->ana)->putJson($url, ['record' => true])->assertForbidden();
        $this->as($this->admin)->putJson($url, ['record' => true, 'transcribe' => true])->assertOk()->assertJson(['record' => true, 'transcribe' => true]);
        $this->assertContains(['/call/settings', ['record' => true]], $this->bobCalls);
        $this->as($this->admin)->getJson($url)->assertJson(['record' => true, 'transcribe' => true, 'can_transcribe' => true]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);

        $call = $this->ringing('GRAVADA');
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertOk();
        // Contato fala no 1º segundo; atendente responde no 3º
        $this->recording = self::stereo(4, [0], [2]);
        $this->groq = [
            ['text' => 'Oi, quero saber do pedido', 'segments' => [['start' => 0.1, 'text' => ' Oi, quero saber do pedido']]],
            ['text' => 'Claro, já vejo', 'segments' => [['start' => 2.0, 'text' => 'Claro, já vejo']]],
        ];
        $this->event('CallEnded', ['callId' => 'GRAVADA', 'status' => 'ended', 'durationSec' => 4, 'fromMe' => false, 'recorded' => true, 'recordingUrl' => '/call/recording/GRAVADA']);

        $call = Store::system()->find('calls', $call['id']);
        $this->assertStringEndsWith('.wav', (string) $call['recording_url']);
        $this->assertEquals([
            ['speaker' => 'contact', 'text' => 'Oi, quero saber do pedido', 'start' => 0.1],
            ['speaker' => 'agent', 'text' => 'Claro, já vejo', 'start' => 2],
        ], $call['transcript']);
        $this->assertCount(2, $this->transcribed);
        $this->assertSame('Bearer gsk-empresa', $this->transcribed[0]->header('Authorization')[0]);
        // Cópia da BOB apagada depois de guardada aqui
        $this->assertContains('/call/recording/GRAVADA', array_column($this->bobCalls, 0));
    }

    public function test_sem_transcricao_ligada_so_guarda_a_gravacao(): void
    {
        $this->enable();
        $this->as($this->admin)->putJson('/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls', ['record' => true])->assertOk()->assertJson(['record' => true, 'transcribe' => false]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        $call = $this->ringing('SOGRAVA');
        $this->recording = self::stereo(1, [0], []);
        $this->event('CallEnded', ['callId' => 'SOGRAVA', 'status' => 'ended', 'recorded' => true]);
        $call = Store::system()->find('calls', $call['id']);
        $this->assertNotEmpty($call['recording_url']);
        $this->assertEmpty($call['transcript']);
        $this->assertSame([], $this->transcribed);

        // Sem "recorded" no evento nada é baixado
        $call = $this->ringing('SEMGRAVACAO');
        $this->event('CallEnded', ['callId' => 'SEMGRAVACAO', 'status' => 'ended']);
        $this->assertNotContains('GET /call/recording/SEMGRAVACAO', array_column($this->bobCalls, 0));
    }

    public function test_canal_novo_no_servidor_do_omniflow_ja_nasce_com_chamadas_ligadas(): void
    {
        $this->assertSame([true, ['enabled' => true]], $this->bornWith);
    }

    public function test_canal_que_desligou_as_chamadas_nao_e_religado(): void
    {
        $service = app(WhatsappBobService::class);
        $channel = $service->mergeConfig($this->channel, ['instance_id' => null]);
        $channel = $service->ensureInstance($channel);
        $this->assertFalse($channel['config']['calls_enabled']);
        $this->assertNull(collect($this->bobCalls)->firstWhere(0, '/call/settings'));
    }

    private function user(string $email, string $role, string $name, ?string $tenant = null): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant ?? $this->tenantId, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant ?? $this->tenantId, 'role' => $role]);

        return $id;
    }

    private function as(string $id): self
    {
        return $this->actingAs(User::find($id));
    }

    private function event(string $event, array $data): void
    {
        $creds = ChannelCredentials::get($this->channel);
        $this->postJson('/api/webhooks/whatsapp-bob/'.$this->channel['id'].'/'.$creds['webhook_secret'], [
            'event' => $event, 'instanceId' => $this->channel['config']['instance_id'], 'instanceToken' => $creds['instance_token'], 'data' => $data,
        ])->assertOk();
    }

    private function enable(): void
    {
        $this->as($this->admin)->putJson('/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls', ['enabled' => true])->assertOk();
        $this->channel = Store::system()->find('channels', $this->channel['id']);
    }

    private function ringing(string $id = 'CALL1', string $number = '5511988887777', bool $video = false): array
    {
        $this->event('CallRinging', ['callId' => $id, 'number' => $number, 'remoteJid' => $number.'@s.whatsapp.net', 'fromMe' => false, 'isVideo' => $video, 'status' => 'ringing', 'startedAt' => time()]);

        return Store::system()->first('calls', ['external_call_id' => $id]);
    }

    public function test_so_administrador_liga_as_chamadas_e_o_webhook_passa_a_receber_call(): void
    {
        $this->as($this->ana)->putJson('/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls', ['enabled' => true])->assertForbidden();
        $res = $this->as($this->admin)->putJson('/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls', ['enabled' => true])->assertOk();
        $this->assertTrue($res->json('channel.config.calls_enabled'));
        $this->assertArrayNotHasKey('credentials_encrypted', $res->json('channel'));

        $hook = collect($this->bobCalls)->first(fn ($c) => str_ends_with($c[0], '/webhook'));
        $this->assertContains('CALL', $hook[1]['subscribe']);
        $this->assertStringContainsString('/api/webhooks/whatsapp-bob/'.$this->channel['id'].'/', $hook[1]['webhook']);
        $this->assertSame(['enabled' => true], collect($this->bobCalls)->firstWhere(0, '/call/settings')[1]);

        $this->as($this->ana)->getJson('/api/calls/channels')->assertOk()->assertJsonPath('channels.0.calls_enabled', true);
        $ice = $this->as($this->ana)->getJson('/api/calls/ice-servers?channel_id='.$this->channel['id'])->assertOk();
        $this->assertSame('temp', $ice->json('iceServers.1.credential'));
    }

    public function test_chamada_tocando_vira_registro_com_contato_e_tempo_real(): void
    {
        $this->enable();
        $call = $this->ringing();
        $this->assertSame('ringing', $call['status']);
        $this->assertSame('inbound', $call['direction']);
        $this->assertSame($this->tenantId, $call['tenant_id']);
        $this->assertNotNull($call['contact_id']);
        $this->assertSame('5511988887777', Store::system()->find('contacts', $call['contact_id'])['phone']);
        $this->assertTrue(DB::table('realtime_events')->where('table_name', 'calls')->where('tenant_id', $this->tenantId)->exists());

        // Evento repetido não duplica
        $this->ringing();
        $this->assertSame(1, DB::table('calls')->count());
    }

    public function test_primeiro_atendente_leva_e_o_segundo_recebe_409(): void
    {
        $this->enable();
        $call = $this->ringing();
        $res = $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0 oferta-ana'])->assertOk();
        $this->assertSame("v=0\r\nresposta-bob", $res->json('sdp'));
        $this->assertSame($this->ana, $res->json('call.user_id'));
        $this->assertSame('connected', $res->json('call.status'));
        $answer = collect($this->bobCalls)->firstWhere(0, '/call/answer');
        $this->assertSame(['callId' => 'CALL1', 'sdp' => 'v=0 oferta-ana', 'agent' => 'Ana'], $answer[1]);

        $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0 oferta-bruno'])->assertStatus(409);
        $this->assertCount(1, collect($this->bobCalls)->where(0, '/call/answer'));

        // Só quem atendeu mexe no microfone; o outro atendente não
        $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/mute", ['muted' => true])->assertForbidden();
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/mute", ['muted' => true])->assertOk()->assertJsonPath('call.muted', true);
    }

    public function test_falha_ao_atender_libera_a_chamada_para_outro(): void
    {
        $this->enable();
        $call = $this->ringing();
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'quebrada'])->assertStatus(422);
        $this->assertNull(DB::table('calls')->where('id', $call['id'])->value('user_id'));
        $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0 ok'])->assertOk();
    }

    public function test_chamada_encerrada_entra_na_conversa_com_duracao(): void
    {
        $this->enable();
        $call = $this->ringing();
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertOk();
        // Atendimento aberto do contato
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $this->tenantId, 'contact_id' => $call['contact_id'], 'channel_id' => $this->channel['id'],
            'channel' => 'whatsapp_bob', 'status' => 'open', 'priority' => 'medium']);
        $this->event('CallEnded', ['callId' => 'CALL1', 'status' => 'ended', 'reason' => 'hangup', 'durationSec' => 192, 'fromMe' => false]);

        $call = Store::system()->find('calls', $call['id']);
        $this->assertSame('ended', $call['status']);
        $this->assertSame(192, $call['duration_seconds']);
        $msg = DB::table('messages')->where('external_message_id', 'call:CALL1')->first();
        $this->assertSame($ticket['id'], $msg->ticket_id);
        $this->assertSame('📞 Chamada de voz recebida · 03:12 · Ana', $msg->content);
        $this->assertSame($ticket['id'], $call['ticket_id']);

        // Evento repetido não duplica a mensagem
        $this->event('CallEnded', ['callId' => 'CALL1', 'status' => 'ended']);
        $this->assertSame(1, DB::table('messages')->where('external_message_id', 'call:CALL1')->count());
    }

    public function test_chamada_perdida_abre_atendimento_para_retornar(): void
    {
        $this->enable();
        $this->ringing('PERDIDA', '5521977776666', true);
        $this->event('CallEnded', ['callId' => 'PERDIDA', 'status' => 'missed', 'reason' => 'timeout']);
        $call = Store::system()->first('calls', ['external_call_id' => 'PERDIDA']);
        $this->assertSame('missed', $call['status']);
        $ticket = Store::system()->find('tickets', $call['ticket_id']);
        $this->assertSame('open', $ticket['status']);
        $this->assertSame('📹 Chamada de vídeo perdida', $ticket['last_message']);
    }

    public function test_navegador_sem_audio_fica_como_falha_com_o_motivo(): void
    {
        $this->enable();
        $call = $this->ringing('SEMAUDIO');
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertOk();
        $this->event('CallEnded', ['callId' => 'SEMAUDIO', 'status' => 'failed', 'reason' => 'browser_unreachable', 'fromMe' => false]);

        $call = Store::system()->find('calls', $call['id']);
        $this->assertSame('failed', $call['status']);
        $this->assertSame('browser_unreachable', $call['reason']);
        $msg = DB::table('messages')->where('external_message_id', 'call:SEMAUDIO')->value('content');
        $this->assertStringContainsString('o navegador não conectou ao áudio', $msg);
    }

    public function test_oferta_chega_a_bob_com_a_quebra_de_linha_final(): void
    {
        // Sem o CRLF final a BOB recusa: "oferta SDP inválida: failed to unmarshal SDP: EOF"
        $this->enable();
        $call = $this->ringing('CRLF');
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => "v=0\r\na=x\r\n"])->assertOk();
        $this->as($this->ana)->postJson('/api/calls/start', ['channel_id' => $this->channel['id'], 'phone' => '5511977776666', 'sdp' => " v=0\r\n"])->assertOk();
        $this->assertSame("v=0\r\na=x\r\n", collect($this->bobCalls)->firstWhere(0, '/call/answer')[1]['sdp']);
        $this->assertSame(" v=0\r\n", collect($this->bobCalls)->firstWhere(0, '/call/start')[1]['sdp']);
    }

    public function test_testar_chamadas_conecta_sem_ligar_para_ninguem(): void
    {
        $body = ['channel_id' => $this->channel['id'], 'sdp' => 'v=0'];
        $this->as($this->ana)->postJson('/api/calls/test', $body)->assertStatus(422);
        $this->enable();
        $this->as($this->ana)->postJson('/api/calls/test', $body)->assertOk()->assertJsonPath('sdp', "v=0\r\nteste-bob");
        $sent = collect($this->bobCalls)->firstWhere(0, '/call/test')[1];
        $this->assertSame('Ana', $sent['agent']);
        $this->assertSame(0, DB::table('calls')->count());
    }

    public function test_recusada_automaticamente_fica_no_historico_sem_abrir_atendimento(): void
    {
        $this->enable();
        $this->event('CallEnded', ['callId' => 'AUTO', 'number' => '5531966665555', 'fromMe' => false, 'status' => 'rejected', 'reason' => 'rejected']);
        $call = Store::system()->first('calls', ['external_call_id' => 'AUTO']);
        $this->assertSame('rejected', $call['status']);
        $this->assertSame(0, DB::table('tickets')->count());
    }

    public function test_ligar_para_um_numero_exige_chamadas_ligadas(): void
    {
        $body = ['channel_id' => $this->channel['id'], 'phone' => '+55 (11) 98888-7777', 'video' => false, 'sdp' => 'v=0'];
        $this->as($this->ana)->postJson('/api/calls/start', $body)->assertStatus(422);
        $this->enable();
        $res = $this->as($this->ana)->postJson('/api/calls/start', $body)->assertOk();
        $this->assertSame('outbound', $res->json('call.direction'));
        $this->assertSame($this->ana, $res->json('call.user_id'));
        $this->assertSame('5511988887777', collect($this->bobCalls)->firstWhere(0, '/call/start')[1]['number']);
        // O evento CallRinging da própria ligação não cria outra linha
        $this->event('CallRinging', ['callId' => $res->json('call.external_call_id'), 'number' => '5511988887777', 'fromMe' => true, 'status' => 'ringing']);
        $this->assertSame(1, DB::table('calls')->count());
        $this->event('CallConnected', ['callId' => $res->json('call.external_call_id'), 'status' => 'connected', 'answeredAt' => time()]);
        $this->assertSame('connected', DB::table('calls')->value('status'));
    }

    public function test_transferencia_para_outro_atendente(): void
    {
        $this->enable();
        $call = $this->ringing();
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertOk();
        $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/take", ['sdp' => 'v=0'])->assertForbidden();
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/transfer", ['user_id' => $this->bruno])->assertOk()->assertJsonPath('call.transfer_to', $this->bruno);
        $res = $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/take", ['sdp' => 'v=0 bruno'])->assertOk();
        $this->assertSame($this->bruno, $res->json('call.user_id'));
        $this->assertNull($res->json('call.transfer_to'));
        $this->assertSame('Bruno', collect($this->bobCalls)->firstWhere(0, '/call/transfer')[1]['agent']);
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/hangup")->assertForbidden();
        $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/hangup")->assertOk();
    }

    public function test_outra_empresa_nao_ve_nem_atende(): void
    {
        $this->enable();
        $call = $this->ringing();
        $outra = $this->tenant();
        DB::table('tenants')->where('id', $outra)->update(['is_active' => true, 'subscription_status' => 'active', 'expiry_date' => now()->utc()->addDays(30)->format('Y-m-d H:i:s.u')]);
        $estranho = $this->user('x@outra.dev', 'tenant_admin', 'Estranho', $outra);
        $this->as($estranho)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertNotFound();
        $this->as($estranho)->getJson('/api/calls/ice-servers?channel_id='.$this->channel['id'])->assertNotFound();
        $rows = $this->as($estranho)->postJson('/api/data', ['table' => 'calls', 'op' => 'select', 'select' => 'id'])->assertOk();
        $this->assertSame([], $rows->json('data'));
        $mine = $this->as($this->ana)->postJson('/api/data', ['table' => 'calls', 'op' => 'select', 'select' => 'id,status'])->assertOk();
        $this->assertCount(1, $mine->json('data'));

        // Histórico da tela Chamadas: nome de quem atendeu vem junto
        DB::table('calls')->where('id', $call['id'])->update(['user_id' => $this->ana]);
        $hist = $this->as($this->ana)->postJson('/api/data', ['table' => 'calls', 'op' => 'select', 'select' => '*, user:profiles!calls_user_id_fkey(full_name)'])->assertOk();
        $this->assertSame('Ana', $hist->json('data.0.user.full_name'));
    }

    public function test_administrador_escolhe_quais_atendentes_recebem_chamadas(): void
    {
        $this->enable();
        $url = '/api/channels/'.$this->channel['id'].'/whatsapp-bob/calls';
        $this->as($this->ana)->putJson($url, ['agents' => [$this->ana]])->assertForbidden();

        // Tela do administrador: pessoas da empresa e, no começo, todos recebem
        $get = $this->as($this->admin)->getJson($url)->assertOk();
        $this->assertSame([], $get->json('agents'));
        $this->assertEqualsCanonicalizing(['Admin', 'Ana', 'Bruno'], array_column($get->json('members'), 'full_name'));
        $this->as($this->bruno)->getJson('/api/calls/channels')->assertJsonPath('channels.0.can_receive', true);

        // Só a Ana recebe; pessoa de outra empresa é ignorada; as chamadas continuam ligadas
        $outra = $this->tenant();
        $estranho = $this->user('y@outra.dev', 'agent', 'Estranho', $outra);
        $res = $this->as($this->admin)->putJson($url, ['agents' => [$this->ana, $estranho]])->assertOk();
        $this->assertSame([$this->ana], $res->json('agents'));
        $this->assertTrue($res->json('channel.config.calls_enabled'));
        $this->as($this->admin)->putJson($url, ['agents' => [$estranho]])->assertStatus(422);

        $this->as($this->ana)->getJson('/api/calls/channels')->assertJsonPath('channels.0.can_receive', true);
        $this->as($this->bruno)->getJson('/api/calls/channels')->assertJsonPath('channels.0.can_receive', false);

        $call = $this->ringing();
        $this->as($this->bruno)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertForbidden();
        $this->assertNull(Store::system()->find('calls', $call['id'])['user_id']);
        $this->as($this->ana)->postJson("/api/calls/{$call['id']}/answer", ['sdp' => 'v=0'])->assertOk();

        // Lista vazia volta a tocar para todos
        $this->as($this->admin)->putJson($url, ['agents' => []])->assertOk();
        $this->as($this->bruno)->getJson('/api/calls/channels')->assertJsonPath('channels.0.can_receive', true);
    }

    public function test_consulta_de_status_nao_apaga_as_chamadas_ligadas_por_outra_requisicao(): void
    {
        // A tela consulta o status do canal a cada 4 s. Ela leu o canal antes de o administrador
        // ligar as chamadas e gravou depois: a configuração antiga não pode desligar as chamadas.
        $antigo = Store::system()->find('channels', $this->channel['id']);
        $this->enable();
        app(WhatsappBobService::class)->mergeConfig($antigo, ['last_status_at' => now()->toIso8601String()]);
        $this->assertTrue(Store::system()->find('channels', $this->channel['id'])['config']['calls_enabled']);
        $this->as($this->ana)->getJson('/api/calls/channels')->assertJsonPath('channels.0.calls_enabled', true);
    }

    public function test_administrador_apaga_uma_varias_ou_todas_as_chamadas_do_historico(): void
    {
        $this->enable();
        foreach (['H1', 'H2', 'H3', 'H4'] as $id) {
            $this->ringing($id);
            $this->event('CallEnded', ['callId' => $id, 'status' => $id === 'H4' ? 'missed' : 'ended']);
        }
        $this->ringing('VIVA');
        // No teste o app é o mesmo entre as requisições: sem isto os webhooks acima (processados
        // depois da resposta) rodariam de novo a cada requisição e recriariam as chamadas apagadas
        (fn () => $this->terminatingCallbacks = [])->call($this->app);
        $id = fn (string $ext) => Store::system()->first('calls', ['external_call_id' => $ext])['id'];
        // Gravação guardada aqui sai do disco junto
        [$path, $url] = \App\Support\MediaStorage::put('ticket-media', $this->tenantId, 'RIFF', 'audio/wav', 'ligacao-H1.wav');
        DB::table('calls')->where('id', $id('H1'))->update(['recording_url' => $url]);
        $this->assertTrue(\App\Support\MediaStorage::disk()->exists('ticket-media/'.$path));
        $outra = $this->tenant();
        $estranho = $this->user('z@outra.dev', 'tenant_admin', 'Estranho', $outra);

        // Atendente não apaga; administrador de outra empresa não alcança
        $this->as($this->ana)->deleteJson('/api/calls/history', ['ids' => [$id('H1')]])->assertForbidden();
        $this->as($estranho)->deleteJson('/api/calls/history', ['ids' => [$id('H1')]])->assertOk()->assertJson(['deleted' => 0]);
        $this->as($estranho)->deleteJson('/api/calls/history', ['all' => true])->assertOk()->assertJson(['deleted' => 0]);
        $this->as($this->admin)->deleteJson('/api/calls/history', [])->assertStatus(422);

        // Uma (com a gravação) e, na BOB, o registro também
        $this->bobCalls = [];
        $this->as($this->admin)->deleteJson('/api/calls/history', ['ids' => [$id('H1'), 'nao-e-uuid']])->assertOk()->assertJson(['deleted' => 1]);
        $this->assertNull(Store::system()->first('calls', ['external_call_id' => 'H1']));
        $this->assertFalse(\App\Support\MediaStorage::disk()->exists('ticket-media/'.$path));
        $this->assertContains(['/call/history', ['callIds' => ['H1']]], $this->bobCalls);

        // Várias; a em andamento não sai
        $this->as($this->admin)->deleteJson('/api/calls/history', ['ids' => [$id('H2'), $id('VIVA')]])->assertOk()->assertJson(['deleted' => 1]);
        // Todas do filtro (perdidas) e depois todas
        $this->as($this->admin)->deleteJson('/api/calls/history', ['all' => true, 'status' => 'missed'])->assertOk()->assertJson(['deleted' => 1]);
        $this->assertNotNull(Store::system()->first('calls', ['external_call_id' => 'H3']));
        $this->as($this->admin)->deleteJson('/api/calls/history', ['all' => true])->assertOk()->assertJson(['deleted' => 1]);
        $this->assertSame(['VIVA'], DB::table('calls')->pluck('external_call_id')->all());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'calls.history_deleted')->where('tenant_id', $this->tenantId)->exists());
    }
}
