<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Store;
use App\Services\Channels\ChannelCredentials;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

class ProvisioningTest extends EvolutionGoTestCase
{
    public function test_provisiona_canal_instancia_e_webhook_sem_duplicar(): void
    {
        $this->fakeApi();
        $tenant = $this->tenant();

        $first = app(EvolutionGoProvisioner::class)->run();
        $this->assertSame('provisioned', $first['status'], $first['message']);

        $channels = Store::system()->all('channels', ['type' => 'evolution_go']);
        $this->assertCount(1, $channels);
        $channel = $channels[0];
        $this->assertSame($tenant, $channel['tenant_id']);
        $this->assertSame('omniflow', $channel['config']['instance_name']);
        $this->assertSame('inst-1', $channel['config']['instance_id']);
        $this->assertTrue($channel['is_default']);

        $creds = ChannelCredentials::get($channel);
        $this->assertNotEmpty($creds['instance_token']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/instance/connect')
            && $r->data()['webhookUrl'] === 'https://omniflow.test/api/webhooks/evolution-go/'.$channel['id'].'/'.$creds['webhook_secret']
            && in_array('MESSAGE', $r->data()['subscribe'], true));

        // Segunda execução: mesmo canal, mesma instância
        $second = app(EvolutionGoProvisioner::class)->run();
        $this->assertSame('provisioned', $second['status']);
        $this->assertCount(1, Store::system()->all('channels', ['type' => 'evolution_go']));
        $this->assertCount(1, $this->instances);
        $this->assertSame('provisioned', EvolutionGoProvisioner::lastResult()['status']);
    }

    public function test_informa_licenca_pendente_e_servidor_fora(): void
    {
        $this->fakeApi(licensed: false);
        $this->tenant();
        $this->assertSame('license_required', app(EvolutionGoProvisioner::class)->run()['status']);

        Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('Connection refused'));
        $this->assertSame('offline', app(EvolutionGoProvisioner::class)->run()['status']);
    }

    public function test_sem_empresa_aguarda_e_desligada_nao_faz_nada(): void
    {
        $this->fakeApi();
        $this->assertSame('no_tenant', app(EvolutionGoProvisioner::class)->run()['status']);

        config(['evolution-go.enabled' => false]);
        $this->assertSame('disabled', app(EvolutionGoProvisioner::class)->run()['status']);
    }

    public function test_comando_artisan(): void
    {
        $this->fakeApi(loggedIn: true);
        $this->tenant();
        $this->artisan('evolution-go:provision')->expectsOutputToContain('[connected]')->assertSuccessful();
        $this->artisan('evolution-go:status')->expectsOutputToContain('Licença ativa')->assertSuccessful();
    }
}
