<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Flows\FlowRunner;
use Illuminate\Console\Command;

/** Fluxos do robô: continua as conversas paradas num bloco "Esperar" cujo tempo já passou. */
class ResumeFlows extends Command
{
    protected $signature = 'flows:resume {--limite=200 : Máximo de conversas por rodada}';

    protected $description = 'Continua os fluxos do robô que estavam esperando um tempo';

    public function handle(FlowRunner $runner): int
    {
        $n = $runner->resumeDue(max(1, (int) $this->option('limite')));
        if ($n > 0) {
            $this->info("{$n} conversa(s) retomada(s).");
        }

        return self::SUCCESS;
    }
}
