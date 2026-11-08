<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\WhatsappBob;

use App\Data\Store;
use App\Models\User;
use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelManager;
use App\Services\EvolutionGo\EvolutionGoClient;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\WhatsappBob\WhatsappBobProvisioner;
use App\Services\WhatsappBob\WhatsappBobService;
use App\Support\SuperAdmin;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Feature\EvolutionGo\EvolutionGoTestCase;

/**
 * API WhatsApp BOB: mesma API da Evolution Go, mas outro servidor, outro tipo de canal
 * (whatsapp_bob) e outro endereço de webhook. A Evolution Go continua funcionando ao lado.
 */
class WhatsappBobTest extends EvolutionGoTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // A BOB responde no mesmo servidor simulado; a Evolution Go fica desligada para provar a separação
        config([
            'evolution-go.enabled' => false,
            'whatsapp-bob.enabled' => true,
            'whatsapp-bob.url' => self::URL,
            'whatsapp-bob.api_key' => self::KEY,
            'whatsapp-bob.webhook_base_url' => '',
        ]);
    }

    public function test_provisiona_canal_proprio_com_webhook_da_bob(): void
    {
        $this->fakeApi(loggedIn: true);
        $this->tenant();

        $this->assertSame('disabled', app(EvolutionGoProvisioner::class)->run()['status']);
        $result = app(WhatsappBobProvisioner::class)->run();
        $this->assertSame('connected', $result['status']);
        $this->assertSame('connected', WhatsappBobProvisioner::lastResult()['status']);

        $channel = Store::system()->first('channels', ['type' => 'whatsapp_bob']);
        $this->assertSame('WhatsApp (API WhatsApp BOB)', $channel['name']);
        $this->assertNull(Store::system()->first('channels', ['type' => 'evolution_go']));

        $connect = collect($this->calls)->firstWhere(0, '/instance/connect');
        $this->assertStringContainsString('/api/webhooks/whatsapp-bob/'.$channel['id'].'/', $connect[1]['webhookUrl']);
        $this->assertInstanceOf(WhatsappBobService::class, app(ChannelManager::class)->driver($channel['type']));
    }

    public function test_mensagem_recebida_pela_bob_vira_ticket_do_canal(): void
    {
        $this->fakeApi(loggedIn: true);
        $this->tenant();
        app(WhatsappBobProvisioner::class)->run();
        $channel = Store::system()->first('channels', ['type' => 'whatsapp_bob']);
        $creds = ChannelCredentials::get($channel);

        $payload = [
            'event' => 'Message',
            'instanceId' => $channel['config']['instance_id'],
            'instanceToken' => $creds['instance_token'],
            'data' => [
                'Info' => ['Chat' => '5594988887777@s.whatsapp.net', 'Sender' => '5594988887777@s.whatsapp.net', 'IsFromMe' => false, 'IsGroup' => false,
                    'ID' => '3EB0BOB0001', 'PushName' => 'Cliente BOB', 'Timestamp' => '2026-11-07T12:00:00Z'],
                'Message' => ['conversation' => 'Oi pela BOB'],
            ],
        ];

        // Segredo errado ou rota da Evolution Go não aceitam o canal da BOB
        $this->postJson('/api/webhooks/whatsapp-bob/'.$channel['id'].'/segredoerrado1234', $payload)->assertForbidden();
        $this->postJson('/api/webhooks/evolution-go/'.$channel['id'].'/'.$creds['webhook_secret'], $payload)->assertNotFound();

        $this->postJson('/api/webhooks/whatsapp-bob/'.$channel['id'].'/'.$creds['webhook_secret'], $payload)->assertOk();

        $contact = Store::system()->first('contacts', ['phone' => '5594988887777']);
        $ticket = Store::system()->first('tickets', ['contact_id' => $contact['id']]);
        $this->assertSame($channel['id'], $ticket['channel_id']);
        $this->assertSame('whatsapp_bob', $ticket['channel']);
        $this->assertSame('Oi pela BOB', Store::system()->first('messages', ['ticket_id' => $ticket['id']])['content']);
        $this->assertSame('whatsapp_bob', DB::table('webhook_logs')->value('gateway'));

        // Resposta sai pela BOB
        app(ChannelManager::class)->driver('whatsapp_bob')->sendText($channel, $contact, 'Resposta pela BOB');
        $sent = collect($this->calls)->firstWhere(0, '/send/text');
        $this->assertSame('Resposta pela BOB', $sent[1]['text']);
    }

    public function test_painel_do_super_admin_mostra_status_e_que_a_bob_e_independente(): void
    {
        $this->fakeApi(loggedIn: true);
        $this->actingAs(User::find(SuperAdmin::create('root@teste.dev', 'segredo123', 'Root')));

        $res = $this->getJson('/api/whatsapp-bob/server')->assertOk();
        $res->assertJsonPath('enabled', true);
        $res->assertJsonPath('online', true);
        $this->assertStringContainsString('motor próprio', $res->json('notice'));
        $this->assertStringNotContainsString('Evolution', $res->json('notice'));
        $this->assertNull($res->json('links.evolution_go'));
    }

    public function test_chave_da_bob_so_aparece_para_o_super_admin_quando_pedida(): void
    {
        $this->fakeApi(loggedIn: true);
        $this->actingAs(User::find(SuperAdmin::create('root@teste.dev', 'segredo123', 'Root')));

        $this->assertStringNotContainsString(self::KEY, $this->getJson('/api/whatsapp-bob/server')->assertOk()->getContent());
        $this->getJson('/api/whatsapp-bob/api-key')->assertOk()->assertJsonPath('api_key', self::KEY);
    }

    public function test_chave_da_bob_e_negada_para_quem_nao_e_super_admin(): void
    {
        $this->fakeApi(loggedIn: true);
        $tenant = $this->tenant();
        $user = User::create(['name' => 'Admin', 'email' => 'admin@empresa.dev', 'password' => bcrypt('segredo123')]);
        DB::table('profiles')->insert(['id' => $user->id, 'full_name' => 'Admin', 'tenant_id' => $tenant, 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs($user);

        $this->getJson('/api/whatsapp-bob/api-key')->assertForbidden();
    }

    public function test_desligada_mostra_erro_claro_ao_conectar(): void
    {
        config(['whatsapp-bob.enabled' => false]);
        $this->fakeApi();
        $this->tenant();
        $this->expectExceptionMessage('WHATSAPP_BOB_ENABLED');
        app(WhatsappBobService::class)->clientFor(['type' => 'whatsapp_bob', 'config' => []]);
    }

    public function test_erros_da_bob_citam_a_bob_e_nao_a_evolution_go(): void
    {
        Http::fake(['*' => Http::response(['error' => 'cliente desatualizado'], 500)]);
        try {
            EvolutionGoClient::fromConfig('whatsapp-bob')->listInstances();
            $this->fail('A BOB deveria ter devolvido erro');
        } catch (EvolutionGoException $e) {
            $this->assertSame('API WhatsApp BOB: cliente desatualizado', $e->friendly());
        }

        $offline = new EvolutionGoException('connection refused', 0, profile: 'whatsapp-bob');
        $this->assertStringContainsString('scripts/whatsapp-bob.sh status', $offline->friendly());
        $this->assertStringContainsString('Evolution Go', (new EvolutionGoException('x', 0))->friendly());
    }
}
