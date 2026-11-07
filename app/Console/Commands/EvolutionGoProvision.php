<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\EvolutionGo\EvolutionGoProvisioner;
use Illuminate\Console\Command;

class EvolutionGoProvision extends Command
{
    protected $signature = 'evolution-go:provision {--quiet-if-done : Não roda se o canal padrão já foi provisionado}';

    protected $description = 'Confere a Evolution Go e cria o canal/instância padrão com webhook (idempotente)';

    protected function provisioner(): EvolutionGoProvisioner
    {
        return app(EvolutionGoProvisioner::class);
    }

    public function handle(): int
    {
        $provisioner = $this->provisioner();
        if ($this->option('quiet-if-done')) {
            $last = $provisioner::lastResult();
            if (in_array($last['status'] ?? null, ['provisioned', 'connected', 'disabled'], true)) {
                return self::SUCCESS;
            }
        }
        $result = $provisioner->run();
        $line = sprintf('[%s] %s', $result['status'], $result['message']);
        match ($result['status']) {
            'provisioned', 'connected' => $this->info($line),
            'disabled', 'no_tenant', 'license_required' => $this->warn($line),
            default => $this->error($line),
        };
        if (! empty($result['instance'])) {
            $this->line('  Instância: '.$result['instance'].' · Estado: '.($result['connection_state'] ?? '-'));
        }

        return in_array($result['status'], ['offline', 'error'], true) ? self::FAILURE : self::SUCCESS;
    }
}
