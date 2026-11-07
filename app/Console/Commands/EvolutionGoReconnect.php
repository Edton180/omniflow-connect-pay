<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Data\Store;
use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Console\Command;
use Throwable;

class EvolutionGoReconnect extends Command
{
    protected $signature = 'evolution-go:reconnect {instance? : Nome da instância (vazio = todas as desconectadas)} {--sync-webhooks : Também reaplica o webhook}';

    protected $description = 'Reconecta instâncias travadas da Evolution Go e, se pedido, reaplica os webhooks';

    protected function service(): EvolutionGoService
    {
        return app(EvolutionGoService::class);
    }

    public function handle(): int
    {
        $service = $this->service();
        $where = ['type' => $service::TYPE];
        if ($name = $this->argument('instance')) {
            $where['config->>instance_name'] = $name;
        }
        $channels = Store::system()->all('channels', $where);
        if (! $channels) {
            $this->warn('Nenhum canal encontrado.');

            return self::FAILURE;
        }
        $failed = 0;
        foreach ($channels as $channel) {
            if (empty($channel['config']['instance_id'])) {
                continue;
            }
            $label = $channel['config']['instance_name'] ?? $channel['name'];
            try {
                if ($this->option('sync-webhooks')) {
                    $channel = $service->syncWebhook($channel);
                }
                // Rotina automática: só mexe em números que já estavam conectados e caíram
                if (! $this->argument('instance')) {
                    $state = $channel['config']['connection_state'] ?? '';
                    if ($state === 'open' || empty($channel['config']['phone']) || ! in_array($state, ['reconnecting', 'close', 'failed'], true)) {
                        continue;
                    }
                }
                $channel = $service->reconnect($channel);
                $this->info("{$label}: ".($channel['config']['connection_state'] ?? '-'));
            } catch (Throwable $e) {
                $failed++;
                $this->error("{$label}: ".$e->getMessage());
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
