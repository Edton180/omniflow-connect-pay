<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Broadcast\BroadcastService;
use App\Services\GoEngineBridge;
use Illuminate\Console\Command;

/** Envia os disparos em massa da fila (rodado a cada minuto pelo agendador). */
class RunBroadcasts extends Command
{
    protected $signature = 'broadcasts:run {--segundos=50 : Tempo máximo enviando nesta rodada}';

    protected $description = 'Envia os disparos em massa pendentes e inicia os agendados';

    public function handle(BroadcastService $broadcasts): int
    {
        // Motor em Go no ar: ele já toca as campanhas (envio a envio). Rodar aqui também mandaria em dobro.
        if (GoEngineBridge::alive()) {
            if ($this->output->isVerbose()) {
                $this->info('Motor em Go ativo: os disparos são feitos por ele.');
            }

            return self::SUCCESS;
        }
        $broadcasts->recover();
        $sent = $broadcasts->run(max(5, (int) $this->option('segundos')), fn (string $line) => $this->warn($line));
        if ($sent > 0 || $this->output->isVerbose()) {
            $this->info("{$sent} mensagem(ns) enviada(s).");
        }

        return self::SUCCESS;
    }
}
