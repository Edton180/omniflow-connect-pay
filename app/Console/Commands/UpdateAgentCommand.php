<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\UpdateAgent;
use Illuminate\Console\Command;

/**
 * Ponte entre o painel e o agente de atualização do servidor (scripts/atualizador.sh):
 *   php artisan omniflow:atualizacao --pendente                       pedido pendente em JSON (vazio = nada)
 *   php artisan omniflow:atualizacao --status=done --mensagem="..."   resultado
 */
class UpdateAgentCommand extends Command
{
    protected $signature = 'omniflow:atualizacao {--pendente} {--status=} {--mensagem=}';

    protected $description = 'Atualizações pedidas pelo painel (usado pelo agente do servidor)';

    public function handle(UpdateAgent $agent): int
    {
        if ($this->option('pendente')) {
            if ($req = $agent->takePending()) {
                $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));
            }

            return self::SUCCESS;
        }
        $status = (string) $this->option('status');
        if (! in_array($status, ['running', 'done', 'error'], true)) {
            $this->error('Use --pendente ou --status=running|done|error');

            return self::INVALID;
        }
        $agent->report($status, (string) $this->option('mensagem'));

        return self::SUCCESS;
    }
}
