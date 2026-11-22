<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Engine;

use App\Console\Commands\EngineWebhooks;
use App\Data\Schema;
use App\Data\Viewer;
use App\Models\User;
use App\Services\Broadcast\BroadcastService;
use App\Services\GoEngineBridge;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;
use Throwable;

/**
 * Ponte com o motor em Go: token do WebSocket, assinatura das rotas internas,
 * passo a passo dos disparos e fila de webhooks. Sem o motor, tudo cai no modo antigo.
 */
class GoEngineBridgeTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true,
            'subscription_status' => 'active', 'expiry_date' => now()->utc()->addDays(30), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $role = 'agent'): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $role, 'email' => $role.'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $role]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function redisOrSkip(): void
    {
        config(['omniflow.engine.enabled' => true]);
        try {
            GoEngineBridge::redis()->ping();
        } catch (Throwable) {
            $this->markTestSkipped('Redis indisponível neste ambiente.');
        }
    }

    public function test_sem_motor_o_navegador_usa_consulta_periodica(): void
    {
        config(['omniflow.engine.enabled' => false]);
        $this->getJson('/api/realtime/token')->assertStatus(401);

        $this->actingAs($this->user());
        $this->getJson('/api/realtime/token')->assertOk()->assertExactJson(['enabled' => false, 'mode' => 'polling']);
    }

    public function test_token_do_websocket_e_assinado_com_a_chave_derivada(): void
    {
        $user = $this->user();
        $t = GoEngineBridge::token(new Viewer((string) $user->id), 60);
        [$payload, $sig] = explode('.', $t['token']);
        $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', $payload, GoEngineBridge::key(), true)), '+/', '-_'), '=');
        $this->assertSame($expected, $sig);

        $claims = json_decode(base64_decode(strtr($payload, '-_', '+/')), true);
        $this->assertSame((string) $user->id, $claims['uid']);
        $this->assertSame([$this->tenant], $claims['tids']);
        $this->assertFalse($claims['sa']);
        $this->assertEqualsWithDelta(time() + 60, $claims['exp'], 2);
    }

    public function test_rotas_internas_exigem_assinatura_valida(): void
    {
        config(['omniflow.engine.enabled' => true]);
        $this->postJson('/api/engine/campaigns/active')->assertStatus(401);
        $this->call('POST', '/api/engine/campaigns/active', [], [], [], ['HTTP_X_ENGINE_SIGNATURE' => 't='.time().',s=errada'], '{}')->assertStatus(401);
        // Assinatura antiga (mais de 5 min) também é recusada
        $old = GoEngineBridge::sign('{}', time() - 600);
        $this->call('POST', '/api/engine/campaigns/active', [], [], [], ['HTTP_X_ENGINE_SIGNATURE' => $old, 'CONTENT_TYPE' => 'application/json'], '{}')->assertStatus(401);

        $ok = GoEngineBridge::sign('{}');
        $this->call('POST', '/api/engine/campaigns/active', [], [], [], ['HTTP_X_ENGINE_SIGNATURE' => $ok, 'CONTENT_TYPE' => 'application/json'], '{}')
            ->assertOk()->assertExactJson(['campaigns' => []]);

        // Com o motor desligado, as rotas internas não respondem nem com assinatura certa
        config(['omniflow.engine.enabled' => false]);
        $this->call('POST', '/api/engine/campaigns/active', [], [], [], ['HTTP_X_ENGINE_SIGNATURE' => GoEngineBridge::sign('{}'), 'CONTENT_TYPE' => 'application/json'], '{}')->assertStatus(401);
    }

    public function test_motor_recebe_as_campanhas_e_cada_passo_respeita_a_pausa(): void
    {
        config(['omniflow.engine.enabled' => true]);
        $admin = $this->user('tenant_admin');
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $this->tenant, 'name' => 'Canal', 'type' => 'webchat', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $campaign = Schema::newId();
        DB::table('broadcast_campaigns')->insert(['id' => $campaign, 'tenant_id' => $this->tenant, 'channel_id' => $channel, 'name' => 'Promo', 'message' => 'Oi',
            'status' => 'scheduled', 'scheduled_at' => now()->subMinute(), 'interval_seconds' => 5, 'total_contacts' => 0, 'created_by' => $admin->id, 'created_at' => now(), 'updated_at' => now()]);

        $body = '{}';
        $this->call('POST', '/api/engine/campaigns/active', [], [], [], ['HTTP_X_ENGINE_SIGNATURE' => GoEngineBridge::sign($body), 'CONTENT_TYPE' => 'application/json'], $body)
            ->assertOk()->assertExactJson(['campaigns' => [['id' => $campaign, 'tenant_id' => $this->tenant]]]);
        $this->assertSame('running', DB::table('broadcast_campaigns')->where('id', $campaign)->value('status'));

        // Pausada: o passo não envia nada e manda o motor parar
        DB::table('broadcast_campaigns')->where('id', $campaign)->update(['status' => 'paused']);
        $this->call('POST', "/api/engine/campaigns/{$campaign}/step", [], [], [], ['HTTP_X_ENGINE_SIGNATURE' => GoEngineBridge::sign($body), 'CONTENT_TYPE' => 'application/json'], $body)
            ->assertOk()->assertJson(['state' => 'stopped']);

        // Sem destinatários pendentes: a campanha termina
        DB::table('broadcast_campaigns')->where('id', $campaign)->update(['status' => 'running']);
        $r = app(BroadcastService::class)->step($campaign);
        $this->assertSame('done', $r['state']);
        $this->assertContains(DB::table('broadcast_campaigns')->where('id', $campaign)->value('status'), ['completed', 'failed']);
    }

    public function test_agendador_nao_envia_em_dobro_com_o_motor_no_ar(): void
    {
        $this->redisOrSkip();
        GoEngineBridge::redis()->set(GoEngineBridge::HEARTBEAT, json_encode(['version' => 'teste']), 'EX', 30);
        cache()->store('array')->flush();
        try {
            $this->assertTrue(GoEngineBridge::alive());
            $this->artisan('broadcasts:run --segundos=5 -v')->expectsOutputToContain('Motor em Go ativo')->assertSuccessful();
        } finally {
            GoEngineBridge::redis()->del(GoEngineBridge::HEARTBEAT);
        }
    }

    public function test_alteracoes_viram_aviso_para_a_empresa_no_redis(): void
    {
        $this->redisOrSkip();
        $id = (int) DB::table('realtime_events')->max('id');
        // Publica de verdade e confere pelo número de assinantes (0 = ninguém ouvindo, mas sem erro)
        $this->assertTrue(GoEngineBridge::publish($this->tenant, 'db', ['id' => $id + 1, 'table' => 'tickets', 'event' => 'INSERT']));
        $this->assertTrue(GoEngineBridge::campaignControl(Schema::newId(), $this->tenant, 'pause'));
    }

    public function test_fila_de_webhooks_refaz_a_chamada_original(): void
    {
        $cmd = app(EngineWebhooks::class);
        $kernel = app(Kernel::class);

        // Endereço fora da lista é descartado sem chamar nada
        $this->assertSame(0, $cmd->replay($kernel, json_encode(['path' => '../../admin', 'method' => 'POST', 'body' => ''])));
        $this->assertSame(0, $cmd->replay($kernel, 'não é json'));

        // Webhook de canal com segredo errado: a validação de sempre recusa (não 5xx)
        $env = ['path' => 'canais/'.Schema::newId().'/'.str_repeat('a', 32), 'method' => 'POST', 'query' => '',
            'headers' => ['Content-Type' => ['application/json']], 'body' => base64_encode('{"x":1}'), 'ip' => '203.0.113.9'];
        $status = $cmd->replay($kernel, json_encode($env));
        $this->assertGreaterThanOrEqual(400, $status);
        $this->assertLessThan(500, $status);
    }

    public function test_fila_de_webhooks_no_redis(): void
    {
        $this->redisOrSkip();
        $redis = GoEngineBridge::redis();
        $redis->del(GoEngineBridge::WEBHOOKS);
        $redis->lpush(GoEngineBridge::WEBHOOKS, json_encode(['path' => 'n8n', 'method' => 'POST', 'headers' => ['Content-Type' => ['application/json']], 'body' => base64_encode('{}')]));
        $this->artisan('engine:webhooks --segundos=2 --max=1')->expectsOutputToContain('1 webhook(s) processado(s).')->assertSuccessful();
        $this->assertSame(0, (int) $redis->llen(GoEngineBridge::WEBHOOKS));
    }

    public function test_webhook_com_falha_passageira_volta_para_a_fila_e_depois_vai_para_falhas(): void
    {
        $this->redisOrSkip();
        $redis = GoEngineBridge::redis();
        $redis->del(GoEngineBridge::WEBHOOKS, EngineWebhooks::FAILED);
        // Rota que derruba o processamento: simula erro 500 no Laravel
        \Illuminate\Support\Facades\Route::post('api/webhooks/n8n', fn () => abort(500));
        $cmd = app(EngineWebhooks::class);
        $kernel = app(Kernel::class);
        $raw = json_encode(['path' => 'n8n', 'method' => 'POST', 'headers' => ['Content-Type' => ['application/json']], 'body' => base64_encode('{}')]);

        $this->assertSame(500, $cmd->process($kernel, $raw));
        $this->assertSame(1, (int) $redis->llen(GoEngineBridge::WEBHOOKS));
        $again = json_decode($redis->rpop(GoEngineBridge::WEBHOOKS), true);
        $this->assertSame(1, $again['attempts']);

        $again['attempts'] = EngineWebhooks::MAX_ATTEMPTS - 1;
        $cmd->process($kernel, json_encode($again));
        $this->assertSame(0, (int) $redis->llen(GoEngineBridge::WEBHOOKS));
        $this->assertSame(1, (int) $redis->llen(EngineWebhooks::FAILED));
        $redis->del(EngineWebhooks::FAILED);
    }
}
