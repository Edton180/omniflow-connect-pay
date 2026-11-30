<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Services\System\DomainService;
use Illuminate\Support\Facades\File;
use InvalidArgumentException;
use Tests\TestCase;

/** Certificado HTTPS: validade conferida pelo sistema e renovação pelo agente do servidor. */
class CertificateRenewalTest extends TestCase
{
    private function clean(): void
    {
        foreach (['renovar.json', 'renovacao.json', 'certificado.json'] as $f) {
            File::delete(storage_path('app/dominios/'.$f));
        }
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->clean();
    }

    protected function tearDown(): void
    {
        $this->clean();
        parent::tearDown();
    }

    public function test_situacao_do_certificado_pelos_dias_que_faltam(): void
    {
        $this->assertSame('ok', DomainService::certState(['valid' => true, 'days_left' => 60]));
        $this->assertSame('expiring', DomainService::certState(['valid' => true, 'days_left' => DomainService::CERT_ALERT_DAYS]));
        $this->assertSame('expiring', DomainService::certState(['valid' => true, 'days_left' => 0]));
        $this->assertSame('expired', DomainService::certState(['valid' => true, 'days_left' => -1]));
        $this->assertSame('invalid', DomainService::certState(['valid' => false, 'error' => 'sem HTTPS']));
    }

    public function test_so_dominio_publico_recebe_certificado(): void
    {
        $this->assertTrue(DomainService::isPublicDomain('atendimento.empresa.com.br'));
        $this->assertFalse(DomainService::isPublicDomain('localhost'));
        $this->assertFalse(DomainService::isPublicDomain('192.168.0.10'));
        $this->assertFalse(DomainService::isPublicDomain(''));
    }

    public function test_quem_renova_em_cada_modo(): void
    {
        $svc = app(DomainService::class);
        config(['app.install_mode' => 'docker']);
        $this->assertSame('caddy', $svc->renewalMethod()['by']);
        config(['app.install_mode' => 'vps']);
        $this->assertSame('certbot', $svc->renewalMethod()['by']);
        config(['app.install_mode' => 'hospedagem']);
        $this->assertSame('hospedagem', $svc->renewalMethod()['by']);
    }

    public function test_renovar_agora_vira_pedido_para_o_agente_uma_vez_so(): void
    {
        config(['app.install_mode' => 'vps']);
        $svc = app(DomainService::class);
        $svc->requestRenewal('sa-1');
        $this->assertSame('pending', $svc->certificates()['renewal']['state']);

        $this->artisan('omniflow:dominios', ['--pendente' => true])
            ->expectsOutputToContain('"acao":"renovar"')
            ->assertSuccessful();
        $this->assertSame('running', $svc->certificates()['renewal']['state']);
        $this->assertNull($svc->takeRenewal(), 'o pedido sai uma vez só');

        $this->artisan('omniflow:dominios', ['--renovacao' => 'ok', '--mensagem' => 'Certificado renovado'])->assertSuccessful();
        $renewal = $svc->certificates()['renewal'];
        $this->assertSame('ok', $renewal['state']);
        $this->assertSame('Certificado renovado', $renewal['message']);

        $this->artisan('omniflow:dominios', ['--renovacao' => 'talvez'])->assertExitCode(2);
    }

    public function test_na_hospedagem_a_renovacao_fica_com_o_autossl(): void
    {
        config(['app.install_mode' => 'hospedagem']);
        $this->expectException(InvalidArgumentException::class);
        app(DomainService::class)->requestRenewal('sa-1');
    }

    public function test_sem_dominio_proprio_nao_ha_certificado_para_conferir(): void
    {
        config(['app.url' => 'http://192.168.0.10:8080', 'evolution-go.enabled' => false, 'app.install_mode' => 'docker']);
        $data = app(DomainService::class)->checkCertificates(false);
        $this->assertSame([], $data['certificates']);
        $this->assertFalse($data['https']);
        $this->assertNotEmpty(app(DomainService::class)->certificates()['checked_at']);
    }

    /** Serviço com a validade simulada (sem abrir conexão), notify sem e-mail configurado. */
    private function withDays(?int $days): DomainService
    {
        config(['app.install_mode' => 'vps', 'app.url' => 'https://atendimento.empresa.com.br', 'evolution-go.enabled' => false]);
        $svc = new class($days) extends DomainService
        {
            public function __construct(private ?int $days) {}

            public function ssl(string $domain, ?string $host = null): array
            {
                return $this->days === null ? ['valid' => false, 'error' => 'sem HTTPS']
                    : ['valid' => true, 'issuer' => "Let's Encrypt", 'days_left' => $this->days];
            }
        };
        $this->app->instance(DomainService::class, $svc);

        return $svc;
    }

    public function test_perto_de_vencer_a_conferencia_pede_a_renovacao_sozinha(): void
    {
        $this->assertNull($this->withDays(60)->checkCertificates()['auto_renew_requested_at']);
        $this->assertNull($this->withDays(60)->takeRenewal());

        $svc = $this->withDays(DomainService::RENEW_BEFORE_DAYS);
        $this->assertNotNull($svc->checkCertificates()['auto_renew_requested_at']);
        $this->assertSame('auto', $svc->certificates()['renewal']['source']);
        $this->assertSame('auto', $svc->takeRenewal()['source']);

        // Não insiste a cada conferência: no máximo a cada 12 horas
        $svc->reportRenewal('error', 'porta 80 fechada');
        $svc->checkCertificates();
        $this->assertNull($svc->takeRenewal());
        $this->travel(13)->hours();
        $svc->checkCertificates();
        $this->assertNotNull($svc->takeRenewal(), 'depois de 12 horas pede de novo');
    }

    public function test_conferencia_do_painel_nao_pede_renovacao(): void
    {
        $this->withDays(null)->checkCertificates(false);
        $this->assertNull(app(DomainService::class)->takeRenewal());
    }

    public function test_hook_do_certbot_registra_a_troca_do_certificado(): void
    {
        $svc = $this->withDays(89);
        $this->artisan('omniflow:dominios', ['--renovacao' => 'ok', '--renovado' => true, '--mensagem' => 'Renovado pelo certbot'])->assertSuccessful();
        $renewal = $svc->certificates()['renewal'];
        $this->assertSame('ok', $renewal['state']);
        $this->assertNotEmpty($renewal['last_renewed_at']);

        // Durante um pedido do painel, o hook só anota a data e o agente grava o resultado
        $svc->requestRenewal('sa-1');
        $svc->takeRenewal();
        $svc->reportRenewal('ok', 'hook', true);
        $this->assertSame('running', $svc->certificates()['renewal']['state']);
        $svc->reportRenewal('ok', 'Certificado renovado pelo certbot e Nginx recarregado.');
        $this->assertNotEmpty($svc->certificates()['renewal']['last_renewed_at'], 'a data da troca não se perde');
    }
}
