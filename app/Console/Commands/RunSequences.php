<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Sequences\SequenceService;
use Illuminate\Console\Command;

/** Envia as etapas das sequências que chegaram na hora (rodado a cada minuto). */
class RunSequences extends Command
{
    protected $signature = 'sequences:run';

    protected $description = 'Envia as etapas das sequências';

    public function handle(SequenceService $sequences): int
    {
        $sent = $sequences->run();
        if ($sent > 0) {
            $this->info("{$sent} etapa(s) enviada(s).");
        }

        return self::SUCCESS;
    }
}
