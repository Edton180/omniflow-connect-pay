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
    protected $signature = 'evolution-go:reconnect {instance? : Nome da instância (vazio = todas as desconectadas)} {--sync-webhooks : Também reaplica o webhook} {--sanitizar : Reinicia a conexão (sem novo QR) dos números conectados que estão sem eventos há horas}';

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
                    if (empty($channel['config']['phone'])) {
                        continue;
                    }
                    if ($this->option('sanitizar') && $this->isZombie($channel)) {
                        $channel = $service->syncWebhook($service->reconnect($channel));
                        $this->info("{$label}: sem eventos há muito tempo, conexão reiniciada (".($channel['config']['connection_state'] ?? '-').')');

                        continue;
                    }
                    // "Conectado" aqui nem sempre é conectado no servidor: a instância pode
                    // cair sem avisar (sem webhook). Confere o status real antes de pular.
                    if (($channel['config']['connection_state'] ?? '') === 'open') {
                        $channel = $service->refreshStatus($channel);
                    }
                    $state = $channel['config']['connection_state'] ?? '';
                    if (! in_array($state, ['reconnecting', 'close', 'failed'], true)) {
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

    /**
     * Instância "zumbi": marcada como conectada, mas sem nenhum evento (mensagem,
     * recibo, presença) há mais de N horas (EVOLUTION_GO_ZOMBIE_HOURS, padrão 6).
     */
    protected function isZombie(array $channel): bool
    {
        if (($channel['config']['connection_state'] ?? '') !== 'open') {
            return false;
        }
        $last = $channel['config']['last_event_at'] ?? $channel['config']['connected_at'] ?? null;
        $hours = (int) config($this->service()::CONFIG.'.zombie_hours', 6);

        return ! $last || \Illuminate\Support\Carbon::parse($last)->lt(now()->subHours(max(1, $hours)));
    }
}
