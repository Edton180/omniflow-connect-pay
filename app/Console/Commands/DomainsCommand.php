<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\DomainService;
use Illuminate\Console\Command;

/**
 * Ponte entre o painel e o agente do servidor (scripts/dominios.sh):
 *   php artisan omniflow:dominios --pendente           pedido pendente em JSON (vazio = nada); um pedido de
 *                                                      "Renovar agora" do painel sai numa linha {"acao":"renovar"}
 *   php artisan omniflow:dominios --status=applied --mensagem="..."
 *   php artisan omniflow:dominios --renovacao=ok --mensagem="..." [--renovado]   resultado da renovação
 *                                                      (--renovado: o certificado foi trocado; usado pelo hook do certbot)
 *   php artisan omniflow:dominios --certificados                    confere a validade (agendado 2x ao dia)
 */
class DomainsCommand extends Command
{
    protected $signature = 'omniflow:dominios {--pendente} {--status=} {--renovacao=} {--mensagem=} {--certificados} {--sem-aviso} {--renovado}';

    protected $description = 'Pedido de troca de domínio e renovação do certificado HTTPS (usado pelo agente do servidor)';

    public function handle(DomainService $domains): int
    {
        if ($this->option('pendente')) {
            $req = $domains->takePending();
            if ($req) {
                $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));
            }
            $renew = $domains->takeRenewal();
            if ($renew) {
                $this->line(json_encode(['acao' => 'renovar', 'id' => $renew['id'] ?? null], JSON_UNESCAPED_SLASHES));
            }

            return self::SUCCESS;
        }
        if ($this->option('certificados')) {
            $data = $domains->checkCertificates(! $this->option('sem-aviso'));
            $this->line(json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

            return self::SUCCESS;
        }
        if ($renewal = (string) $this->option('renovacao')) {
            if (! in_array($renewal, ['ok', 'error'], true)) {
                $this->error('Use --renovacao=ok|error');

                return self::INVALID;
            }
            $domains->reportRenewal($renewal, (string) $this->option('mensagem'), (bool) $this->option('renovado'));

            return self::SUCCESS;
        }
        $status = (string) $this->option('status');
        if (! in_array($status, ['applied', 'error'], true)) {
            $this->error('Use --pendente, --certificados, --renovacao=ok|error ou --status=applied|error');

            return self::INVALID;
        }
        $domains->report($status, (string) $this->option('mensagem'));

        return self::SUCCESS;
    }
}
