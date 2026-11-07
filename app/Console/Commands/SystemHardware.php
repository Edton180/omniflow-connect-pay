<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\SystemHealth;
use Illuminate\Console\Command;

/**
 * Ponte entre o painel e o agente de afinação do servidor (scripts/otimizar-hardware.sh):
 *   php artisan system:hardware                                   hardware e afinação recomendada (JSON)
 *   php artisan system:hardware --pedir                           pede a afinação (como o botão do painel)
 *   php artisan system:hardware --pendente                        pedido pendente em JSON (vazio = nada)
 *   php artisan system:hardware --status=done --mensagem="..." --aplicado='{...}'
 */
class SystemHardware extends Command
{
    protected $signature = 'system:hardware {--pendente} {--pedir} {--status=} {--mensagem=} {--aplicado=}';

    protected $description = 'Afinação do servidor para o hardware atual (usado pelo agente do servidor)';

    public function handle(SystemHealth $health): int
    {
        if ($this->option('pendente')) {
            if ($req = $health->takePending()) {
                $this->line(json_encode($req, JSON_UNESCAPED_SLASHES));
            }

            return self::SUCCESS;
        }
        if ($this->option('pedir')) {
            $this->line(json_encode($health->requestAgent('tune'), JSON_UNESCAPED_SLASHES));

            return self::SUCCESS;
        }
        if ($status = (string) $this->option('status')) {
            if (! in_array($status, ['running', 'done', 'error'], true)) {
                $this->error('Use --status=running|done|error');

                return self::INVALID;
            }
            $applied = json_decode((string) $this->option('aplicado'), true);
            $health->report($status, (string) $this->option('mensagem'), is_array($applied) ? $applied : null);

            return self::SUCCESS;
        }
        $this->line(json_encode(['hardware' => $health->hardwareProfile(), 'tuning' => $health->recommendedTuning()], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

        return self::SUCCESS;
    }
}
