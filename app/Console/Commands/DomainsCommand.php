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
 */
class DomainsCommand extends Command
{
    protected $signature = 'omniflow:dominios {--pendente} {--status=} {--mensagem=}';

    protected $description = 'Pedido de troca de domínio do painel (usado pelo agente do servidor)';

    public function handle(DomainService $domains): int
    {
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
