<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\DataRetention;
use Illuminate\Console\Command;

/** Limpeza pelos prazos de retenção (Super Admin › Saúde do sistema). Roda todo dia às 03:30. */
class DataPrune extends Command
{
    protected $signature = 'data:prune {--emergency : Prazos curtos de logs (disco quase cheio)}';

    protected $description = 'Apaga, em lotes, mídias, mensagens e logs que passaram do prazo de retenção';

    public function handle(DataRetention $retention): int
    {
        $out = $retention->run((bool) $this->option('emergency'), fn (string $line) => $this->line($line));
        $this->info('Concluído: '.json_encode($out));

        return self::SUCCESS;
    }
}
