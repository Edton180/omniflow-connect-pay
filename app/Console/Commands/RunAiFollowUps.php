<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\AI\AiAgents;
use Illuminate\Console\Command;

/** Follow-up dos agentes de IA: retoma as conversas em que o cliente parou de responder (a cada minuto). */
class RunAiFollowUps extends Command
{
    protected $signature = 'ai:follow-ups';

    protected $description = 'Envia os follow-ups dos agentes de IA';

    public function handle(AiAgents $agents): int
    {
        $sent = $agents->runFollowUps();
        if ($sent > 0) {
            $this->info("{$sent} follow-up(s) enviado(s).");
        }

        return self::SUCCESS;
    }
}
