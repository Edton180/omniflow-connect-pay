<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Channels\AttendanceMessages;
use Illuminate\Console\Command;

/** Encerra as conversas sem resposta do cliente (Canais › Configurar › Atendimento › Encerrar sozinho). */
class AutoCloseTickets extends Command
{
    protected $signature = 'tickets:auto-close {--limite=200 : Máximo de conversas por rodada}';

    protected $description = 'Encerra as conversas paradas há mais tempo que o configurado no canal';

    public function handle(AttendanceMessages $attendance): int
    {
        $closed = $attendance->autoClose(max(1, (int) $this->option('limite')));
        if ($closed > 0 || $this->output->isVerbose()) {
            $this->info("{$closed} conversa(s) encerrada(s).");
        }

        return self::SUCCESS;
    }
}
