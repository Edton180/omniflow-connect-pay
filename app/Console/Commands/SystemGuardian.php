<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\DataRetention;
use App\Services\System\SystemHealth;
use App\Support\Settings;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Guardião do sistema (a cada 5 minutos):
 *  - disco acima do alerta: avisa no painel do super admin;
 *  - disco acima do limite de emergência: limpa logs antigos e roda a retenção com prazos curtos de logs.
 *    Conversas, contatos, canais e sessões do WhatsApp nunca são apagados pelo guardião;
 *  - hardware mudou (upgrade da VPS) e a afinação automática está ligada: pede ao agente para reajustar.
 */
class SystemGuardian extends Command
{
    protected $signature = 'system:guardian';

    protected $description = 'Vigia disco, memória e hardware e age antes de o servidor parar';

    public function handle(SystemHealth $health, DataRetention $retention): int
    {
        $disk = $health->disk();
        $used = max((float) ($disk['used_percent'] ?? 0), (float) ($disk['inodes_percent'] ?? 0));
        $alert = (int) Settings::get('guardian_alert_percent');
        $emergency = (int) Settings::get('guardian_emergency_percent');
        $level = $used >= $emergency ? 'emergency' : ($used >= $alert ? 'alert' : 'ok');
        $actions = [];

        if ($level === 'emergency') {
            $actions['logs_removed'] = $this->pruneLogFiles(3);
            $actions['retention'] = $retention->run(true);
            $after = $health->disk();
            $actions['used_after'] = $after['used_percent'];
            Log::warning('Guardião: disco quase cheio, limpeza de emergência feita', ['used' => $used] + $actions);
        } elseif ($level === 'alert') {
            $actions['logs_removed'] = $this->pruneLogFiles(14);
        }

        $hw = $health->hardwareProfile();
        if (Settings::get('hardware_auto_tune') && $health->agentAvailable()) {
            $pending = in_array($hw['agent_status']['state'] ?? null, ['pending', 'running'], true);
            if (! $pending && ($hw['changed'] || ! $hw['last_applied'])) {
                $health->requestAgent('tune');
                $actions['tune_requested'] = $hw['changed'] ? 'hardware mudou' : 'primeira afinação';
            }
        }

        $memory = $health->memory();
        $state = [
            'at' => now()->toIso8601String(),
            'level' => $level,
            'disk_percent' => $used,
            'memory_percent' => $memory['used_percent'],
            'message' => match ($level) {
                'emergency' => "Disco em {$used}%: limpeza de emergência feita (logs e registros antigos). Aumente o disco ou ajuste a retenção.",
                'alert' => "Disco em {$used}%: acima do alerta de {$alert}%. Revise a retenção de mídias.",
                default => 'Tudo certo.',
            },
            'actions' => $actions,
        ];
        Cache::put('omniflow:guardian:last', $state, now()->addDay());
        $this->line(json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return self::SUCCESS;
    }

    /** Apaga arquivos .log (rotacionados) mais antigos que $days e esvazia o laravel.log se passar de 200 MB. */
    private function pruneLogFiles(int $days): int
    {
        $n = 0;
        foreach (glob(storage_path('logs').'/*.log') ?: [] as $file) {
            if (basename($file) === 'laravel.log') {
                if (@filesize($file) > 200 * 1024 * 1024) {
                    @file_put_contents($file, '');
                    $n++;
                }

                continue;
            }
            if (@filemtime($file) < time() - $days * 86400 && @unlink($file)) {
                $n++;
            }
        }

        return $n;
    }
}
