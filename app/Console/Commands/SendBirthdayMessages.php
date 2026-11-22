<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Channels\BirthdayMessages;
use Illuminate\Console\Command;

/** Parabéns aos contatos que fazem aniversário hoje (Canais › Configurar › Atendimento). */
class SendBirthdayMessages extends Command
{
    protected $signature = 'contacts:birthdays {--limite=500 : Máximo de mensagens por rodada}';

    protected $description = 'Envia a mensagem de aniversário configurada nos canais';

    public function handle(BirthdayMessages $birthdays): int
    {
        $sent = $birthdays->sendToday(max(1, (int) $this->option('limite')));
        if ($sent > 0 || $this->output->isVerbose()) {
            $this->info("{$sent} mensagem(ns) de aniversário enviada(s).");
        }

        return self::SUCCESS;
    }
}
