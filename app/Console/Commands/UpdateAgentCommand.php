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
 *   php artisan omniflow:atualizacao --pedir=sistema                  pede como o botão do painel (suporte e testes)
 *   php artisan omniflow:atualizacao --estado                         estado do agente e do último pedido em JSON
 */
class UpdateAgentCommand extends Command
{
    protected $signature = 'omniflow:atualizacao {--pendente} {--status=} {--mensagem=} {--pedir=} {--estado}';

    protected $description = 'Atualizações pedidas pelo painel (usado pelo agente do servidor)';

    public function handle(UpdateAgent $agent): int
    {
        if ($this->option('estado')) {
            $this->line(json_encode($agent->status(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

            return self::SUCCESS;
        }
        if ($target = (string) $this->option('pedir')) {
            try {
                $req = $agent->request($target, 'omniflow', null);
            } catch (\InvalidArgumentException $e) {
                $this->error($e->getMessage());

                return self::FAILURE;
            }
            $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));

            return self::SUCCESS;
        }
        if ($this->option('pendente')) {
            if ($req = $agent->takePending()) {
                $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));
            }

            return self::SUCCESS;
        }
        $status = (string) $this->option('status');
        if (! in_array($status, ['running', 'done', 'error'], true)) {
            $this->error('Use --pendente, --pedir=sistema|evolution|whatsapp_bob, --estado ou --status=running|done|error');

            return self::INVALID;
        }
        $agent->report($status, (string) $this->option('mensagem'));

        return self::SUCCESS;
    }
}
