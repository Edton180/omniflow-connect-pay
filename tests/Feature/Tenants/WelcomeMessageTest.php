<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tenants;

use App\Data\Schema;
use App\Data\Store;
use App\Models\User;
use App\Services\Channels\ChannelCredentials;
use App\Services\Onboarding\WelcomeMessage;
use App\Support\Settings;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

/**
 * Empresa nova (Super admin › Empresas): o administrador recebe as credenciais pelo WhatsApp do
 * super admin (API WhatsApp BOB) e por e-mail.
 */
class WelcomeMessageTest extends TestCase
{
    use RefreshDatabase;

    private array $calls = [];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'app.url' => 'https://omniflow.test',
            'queue.default' => 'sync',
            'whatsapp-bob.enabled' => true,
            'whatsapp-bob.url' => 'http://bob.test:4000',
            'whatsapp-bob.api_key' => 'global-key-123',
        ]);
        $this->actingAs(User::find(SuperAdmin::create('root@teste.dev', 'segredo123', 'Root')));
    }

    /** Canal da API WhatsApp BOB na empresa master, já conectado. */
    private function bobChannel(): array
    {
        $tenantId = (string) DB::table('tenants')->where('slug', 'master-admin')->value('id');
        $channel = Store::system()->insert('channels', [
            'tenant_id' => $tenantId,
            'name' => 'WhatsApp (API WhatsApp BOB)',
            'type' => 'whatsapp_bob',
            'status' => 'connected',
            'config' => ['instance_id' => 'inst-1'],
        ]);
        ChannelCredentials::put($channel, ['instance_token' => 'token-1']);

        return Store::system()->find('channels', $channel['id']);
    }

    private function fakeBob(): void
    {
        $this->calls = [];
        Http::fake(function ($request) {
            $this->calls[] = [parse_url($request->url(), PHP_URL_PATH), $request->data()];

            return Http::response(['data' => ['id' => '3EB0WELCOME']]);
        });
    }

    private function createTenant(array $extra = []): array
    {
        return $this->postJson('/api/functions/create-tenant', array_merge([
            'name' => 'Pizzaria do Zé',
            'admin_name' => 'José',
            'admin_email' => 'jose@pizzaria.dev',
            'admin_password' => 'segredo123',
            'whatsapp' => '(94) 98888-7777',
        ], $extra))->assertOk()->json();
    }

    public function test_empresa_nova_recebe_credenciais_por_whatsapp_e_email(): void
    {
        $this->bobChannel();
        $this->fakeBob();
        config(['mail.default' => 'array']);

        $res = $this->createTenant();

        $this->assertSame([], $res['welcome']['errors']);
        $this->assertTrue($res['welcome']['whatsapp']);
        $this->assertTrue($res['welcome']['email']);

        $send = collect($this->calls)->firstWhere(0, '/send/text');
        $this->assertNotNull($send, 'A mensagem de boas-vindas não foi enviada pela API WhatsApp BOB.');
        $this->assertSame('5594988887777', $send[1]['number']);
        $this->assertStringContainsString('Pizzaria do Zé', $send[1]['text']);
        $this->assertStringContainsString('jose@pizzaria.dev', $send[1]['text']);
        $this->assertStringContainsString('segredo123', $send[1]['text']);
        $this->assertStringContainsString('https://omniflow.test/login', $send[1]['text']);

        $sent = Mail::mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(1, $sent);
        $email = $sent[0]->getOriginalMessage();
        $this->assertSame('jose@pizzaria.dev', $email->getTo()[0]->getAddress());
        $this->assertStringContainsString('Pizzaria do Zé', $email->getSubject());
        $this->assertStringContainsString('segredo123', $email->getTextBody());
    }

    public function test_texto_da_tela_substitui_o_padrao(): void
    {
        $this->bobChannel();
        $this->fakeBob();
        config(['mail.default' => 'log']);

        $this->postJson('/api/functions/system-settings', ['action' => 'save', 'settings' => [
            'welcome_whatsapp_text' => 'Oi {nome}, a {empresa} está no ar. Entre em {link} com {email} / {senha}.',
        ]])->assertOk();

        $this->createTenant();

        $send = collect($this->calls)->firstWhere(0, '/send/text');
        $this->assertSame('Oi José, a Pizzaria do Zé está no ar. Entre em https://omniflow.test/login com jose@pizzaria.dev / segredo123.', $send[1]['text']);
    }

    public function test_sem_whatsapp_e_sem_email_a_empresa_e_criada_do_mesmo_jeito(): void
    {
        $this->fakeBob(); // nenhum canal do super admin
        config(['mail.default' => 'log']);

        $res = $this->createTenant(['whatsapp' => null, 'admin_email' => 'outro@pizzaria.dev']);

        $this->assertTrue($res['success']);
        $this->assertFalse($res['welcome']['whatsapp']);
        $this->assertFalse($res['welcome']['email']);
        $this->assertNotNull(Store::system()->first('tenants', ['name' => 'Pizzaria do Zé']));
        $this->assertNull(collect($this->calls)->firstWhere(0, '/send/text'));
    }

    public function test_boas_vindas_desligadas_nao_enviam_nada(): void
    {
        $this->bobChannel();
        $this->fakeBob();
        config(['mail.default' => 'log']);

        $this->postJson('/api/functions/system-settings', ['action' => 'save', 'settings' => ['welcome_enabled' => false]])->assertOk();

        $res = $this->createTenant();

        $this->assertFalse($res['welcome']['whatsapp']);
        $this->assertNull(collect($this->calls)->firstWhere(0, '/send/text'));
    }

    public function test_canal_escolhido_de_outra_empresa_e_ignorado(): void
    {
        $own = $this->bobChannel();
        $otherTenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $otherTenant, 'name' => 'Outra', 'slug' => 'outra', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $other = Store::system()->insert('channels', ['tenant_id' => $otherTenant, 'name' => 'Da outra', 'type' => 'whatsapp_bob', 'status' => 'connected', 'config' => ['instance_id' => 'inst-2']]);
        ChannelCredentials::put($other, ['instance_token' => 'token-2']);
        $telegram = Store::system()->insert('channels', ['tenant_id' => $own['tenant_id'], 'name' => 'Telegram', 'type' => 'telegram', 'status' => 'active', 'config' => []]);

        $svc = app(WelcomeMessage::class);
        foreach ([$other['id'], $telegram['id']] as $chosen) {
            Settings::save(['welcome_channel_id' => $chosen]);
            $this->assertSame($own['id'], $svc->channel()['id']);
        }
    }
}
