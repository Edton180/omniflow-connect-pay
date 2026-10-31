<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Data\Store;
use App\Services\EvolutionGo\EvolutionGoClient;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Console\Command;
use Throwable;

class EvolutionGoStatus extends Command
{
    protected $signature = 'evolution-go:status {--refresh : Consulta o status de cada canal na API e atualiza o banco}';

    protected $description = 'Mostra a saúde da Evolution Go, a licença e o estado de cada canal';

    public function handle(EvolutionGoService $service): int
    {
        $client = EvolutionGoClient::fromConfig();
        $this->line('Servidor: '.config('evolution-go.url'));
        $online = $client->isOnline();
        $online ? $this->info('API online') : $this->error('API fora do ar');
        if ($online) {
            try {
                $lic = $client->licenseStatus();
                ($lic['status'] ?? '') === 'active' ? $this->info('Licença ativa') : $this->warn('Licença não ativada');
            } catch (EvolutionGoException $e) {
                $this->warn($e->friendly());
            }
        }

        $rows = [];
        foreach (Store::system()->all('channels', ['type' => EvolutionGoService::TYPE], ['created_at' => 'asc']) as $channel) {
            if ($this->option('refresh') && $online) {
                try {
                    $channel = $service->refreshStatus($channel);
                } catch (Throwable $e) {
                    $channel['config']['connection_state'] = 'erro: '.$e->getMessage();
                }
            }
            $rows[] = [
                $channel['name'],
                $channel['config']['instance_name'] ?? '-',
                $channel['config']['phone'] ?? '-',
                $channel['config']['connection_state'] ?? '-',
                $channel['status'],
            ];
        }
        $rows ? $this->table(['Canal', 'Instância', 'Número', 'Conexão', 'Status'], $rows) : $this->line('Nenhum canal Evolution Go cadastrado.');

        return $online ? self::SUCCESS : self::FAILURE;
    }
}
