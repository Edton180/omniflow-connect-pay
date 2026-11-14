<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Store;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\EvolutionGo\EvolutionGoService;

/** QR Code: sessão presa no servidor é recriada e o QR aparece sem reiniciar a Evolution Go. */
class QrCodeTest extends EvolutionGoTestCase
{
    public function test_gera_qr_code_normalmente(): void
    {
        $this->fakeApi();
        $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $channel = Store::system()->first('channels', ['type' => 'evolution_go']);

        $res = app(EvolutionGoService::class)->qrCode($channel);

        $this->assertFalse($res['connected']);
        $this->assertSame('data:image/png;base64,iVBORw0KGgo=', $res['qrcode']);
        $this->assertNull($res['hint']);
        $this->assertNotContains('/instance/reconnect', array_column($this->calls, 0));
    }

    public function test_sessao_presa_e_recriada_e_o_qr_aparece(): void
    {
        $this->fakeApi();
        $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $channel = Store::system()->first('channels', ['type' => 'evolution_go']);
        $this->calls = [];
        $this->qrStuck = true;

        $res = app(EvolutionGoService::class)->qrCode($channel);

        $this->assertContains('/instance/reconnect', array_column($this->calls, 0));
        $this->assertSame('data:image/png;base64,iVBORw0KGgo=', $res['qrcode']);
        $this->assertSame('qr', Store::system()->find('channels', $channel['id'])['config']['connection_state']);
    }

    public function test_nao_derruba_a_sessao_enquanto_o_celular_pareia(): void
    {
        $this->fakeApi();
        $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $channel = Store::system()->first('channels', ['type' => 'evolution_go']);
        $this->calls = [];
        $this->pairing = true;

        app(EvolutionGoService::class)->qrCode($channel);

        $paths = array_column($this->calls, 0);
        $this->assertNotContains('/instance/reconnect', $paths);
        $this->assertNotContains('/instance/connect', $paths);
    }

    public function test_sessao_presa_reconecta_no_maximo_uma_vez_por_minuto(): void
    {
        $this->fakeApi();
        $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $channel = Store::system()->first('channels', ['type' => 'evolution_go']);
        $service = app(EvolutionGoService::class);
        $this->qrStuck = true;
        $service->qrCode($channel);
        $this->qrStuck = true;
        $this->calls = [];

        $service->qrCode(Store::system()->find('channels', $channel['id']));

        $this->assertNotContains('/instance/reconnect', array_column($this->calls, 0));
    }
}
