<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Data\Store;
use App\Services\Channels\Drivers\EmailDriver;
use App\Services\Channels\InboundMessageService;
use Illuminate\Console\Command;
use Throwable;

/** Lê por IMAP os e-mails novos dos canais de e-mail ativos e abre/atualiza tickets. */
class PollEmailChannels extends Command
{
    protected $signature = 'channels:poll-email {--channel= : ID de um canal específico}';

    protected $description = 'Busca e-mails novos (IMAP) dos canais de e-mail';

    public function handle(EmailDriver $driver, InboundMessageService $inbound): int
    {
        $where = ['type' => 'email', 'status' => 'active'];
        if ($id = $this->option('channel')) {
            $where = ['id' => $id];
        }
        foreach (Store::system()->all('channels', $where) as $channel) {
            if (empty($channel['config']['imap_host'])) {
                continue;
            }
            try {
                $messages = $driver->poll($channel);
                foreach ($messages as $message) {
                    $inbound->handle($message);
                }
                EmailDriver::touch($channel);
                $this->line("{$channel['name']}: ".count($messages).' e-mail(s) novo(s)');
            } catch (Throwable $e) {
                EmailDriver::touch($channel, mb_substr($e->getMessage(), 0, 300));
                $this->warn("{$channel['name']}: {$e->getMessage()}");
            }
        }

        return self::SUCCESS;
    }
}
