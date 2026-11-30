<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\DomainService;
use Illuminate\Console\Command;

/**
 * Ponte entre o painel e o agente do servidor (scripts/dominios.sh):
 *   php artisan omniflow:dominios --pendente           pedido pendente em JSON (vazio = nada)
 *   php artisan omniflow:dominios --status=applied --mensagem="..."
 *
 * Renovação do certificado HTTPS:
 *   php artisan omniflow:dominios --renovacao                 renovação pendente em JSON (vazio = nada)
 *   php artisan omniflow:dominios --renovado=ok|error --mensagem="..." [--hook]
 *   php artisan omniflow:dominios --verificar-ssl             agendador: pede a renovação se estiver perto de vencer
 */
class DomainsCommand extends Command
{
    protected $signature = 'omniflow:dominios {--pendente} {--status=} {--mensagem=} {--renovacao} {--renovado=} {--hook} {--verificar-ssl}';

    protected $description = 'Pedido de troca de domínio do painel (usado pelo agente do servidor)';

    public function handle(DomainService $domains): int
    {
        if ($this->option('renovacao')) {
            $req = $domains->takeRenewal();
            if ($req) {
                $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));
            }

            return self::SUCCESS;
        }
        if ($this->option('renovado') !== null) {
            $state = (string) $this->option('renovado');
            if (! in_array($state, ['ok', 'error'], true)) {
                $this->error('Use --renovado=ok|error');

                return self::INVALID;
            }
            $domains->reportRenewal($state, (string) $this->option('mensagem'), (bool) $this->option('hook'));

            return self::SUCCESS;
        }
        if ($this->option('verificar-ssl')) {
            $domain = $domains->autoRenewIfNeeded();
            $this->line($domain ? "Renovação pedida ({$domain} perto de vencer ou sem certificado válido)." : 'Certificados em dia.');

            return self::SUCCESS;
        }
        if ($this->option('pendente')) {
            $req = $domains->takePending();
            if ($req) {
                $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));
            }

            return self::SUCCESS;
        }
        $status = (string) $this->option('status');
        if (! in_array($status, ['applied', 'error'], true)) {
            $this->error('Use --pendente ou --status=applied|error');

            return self::INVALID;
        }
        $domains->report($status, (string) $this->option('mensagem'));

        return self::SUCCESS;
    }
}
