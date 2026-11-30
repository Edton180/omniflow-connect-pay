<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Services\System\DomainService;
use Illuminate\Support\Facades\File;
use InvalidArgumentException;
use Tests\TestCase;

/** Renovação do certificado HTTPS: botão do painel, pedido automático e retorno do servidor. */
class SslRenewalTest extends TestCase
{
    private string $storage;

    /** Validade simulada por domínio (sem abrir conexão de rede). */
    public static array $days = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->storage = sys_get_temp_dir().'/omniflow-ssl-'.uniqid();
        File::ensureDirectoryExists($this->storage.'/app');
        $this->app->useStoragePath($this->storage);
        self::$days = ['atendimento.empresa.com.br' => 60, 'evolution.empresa.com.br' => 60];
        config([
            'app.install_mode' => 'vps',
            'app.url' => 'https://atendimento.empresa.com.br',
            'evolution-go.enabled' => true,
            'evolution-go.public_domain' => 'evolution.empresa.com.br',
        ]);
        $this->app->bind(DomainService::class, fn () => new class extends DomainService
        {
            public function ssl(string $domain): array
            {
                $d = SslRenewalTest::$days[$domain] ?? null;

                return $d === null
                    ? ['valid' => false, 'error' => 'sem HTTPS']
                    : ['valid' => true, 'issuer' => "Let's Encrypt", 'expires_at' => now()->addDays($d)->toIso8601String(), 'days_left' => $d];
            }
        });
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->storage);
        parent::tearDown();
    }

    private function svc(): DomainService
    {
        return app(DomainService::class);
    }

    public function test_botao_renovar_passa_pelo_agente_e_registra_a_validade_nova(): void
    {
        $svc = $this->svc();
        $svc->requestRenewal(false, 'u1');
        $this->assertSame('pending', $svc->read('renovacao.json')['state']);

        $req = $svc->takeRenewal();
        $this->assertSame(['atendimento.empresa.com.br', 'evolution.empresa.com.br'], $req['domains']);
        $this->assertSame('applying', $svc->read('renovacao.json')['state']);
        $this->assertNull($svc->takeRenewal(), 'o mesmo pedido não é entregue duas vezes');

        self::$days['atendimento.empresa.com.br'] = 89;
        $svc->reportRenewal('ok', 'Certificados conferidos.');
        $st = $svc->read('renovacao.json');
        $this->assertSame('ok', $st['state']);
        $this->assertFalse($st['auto']);
        $this->assertNotEmpty($st['last_renewal_at']);
        $this->assertStringContainsString('atendimento.empresa.com.br: válido por mais 89 dias', $st['message']);
    }

    public function test_hospedagem_nao_renova_pelo_painel(): void
    {
        config(['app.install_mode' => 'hospedagem']);
        $this->expectException(InvalidArgumentException::class);
        $this->svc()->requestRenewal(false, null);
    }

    public function test_agendador_pede_a_renovacao_so_quando_falta_pouco(): void
    {
        $svc = $this->svc();
        $this->assertNull($svc->autoRenewIfNeeded());
        $this->assertSame([], $svc->read('renovar.json'));

        self::$days['evolution.empresa.com.br'] = DomainService::RENEW_BEFORE_DAYS - 5;
        $this->assertSame('evolution.empresa.com.br', $svc->autoRenewIfNeeded());
        $this->assertTrue($svc->read('renovar.json')['auto']);

        // Não insiste a cada execução: espera 12 horas para tentar de novo
        $svc->takeRenewal();
        $svc->reportRenewal('error', 'porta 80 fechada');
        $this->assertNull($svc->autoRenewIfNeeded());
        $this->travel(13)->hours();
        $this->assertSame('evolution.empresa.com.br', $svc->autoRenewIfNeeded());
    }

    public function test_agendador_ignora_sistema_sem_https(): void
    {
        config(['app.url' => 'http://1.2.3.4']);
        self::$days = [];
        $this->assertNull($this->svc()->autoRenewIfNeeded());
    }

    public function test_hook_do_certbot_registra_a_renovacao_automatica(): void
    {
        $svc = $this->svc();
        $this->artisan('omniflow:dominios', ['--renovado' => 'ok', '--hook' => true, '--mensagem' => 'Renovado pelo servidor.'])->assertSuccessful();
        $st = $svc->read('renovacao.json');
        $this->assertSame('ok', $st['state']);
        $this->assertTrue($st['auto']);

        // Com um pedido do painel em andamento, o hook não encerra o pedido
        $svc->requestRenewal(false, null);
        $svc->takeRenewal();
        $svc->reportRenewal('ok', 'hook', true);
        $this->assertSame('applying', $svc->read('renovacao.json')['state']);
    }

    public function test_comando_entrega_a_renovacao_pendente_ao_agente(): void
    {
        $this->artisan('omniflow:dominios', ['--renovacao' => true])->doesntExpectOutputToContain('domains');
        $this->svc()->requestRenewal(false, null);
        $this->artisan('omniflow:dominios', ['--renovacao' => true])->expectsOutputToContain('"domains":["atendimento.empresa.com.br","evolution.empresa.com.br"]');
        $this->artisan('omniflow:dominios', ['--verificar-ssl' => true])->expectsOutput('Certificados em dia.');
    }
}
