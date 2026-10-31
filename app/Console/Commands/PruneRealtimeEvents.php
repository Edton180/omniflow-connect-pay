<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class PruneRealtimeEvents extends Command
{
    protected $signature = 'realtime:prune {--minutes=30 : Idade máxima dos eventos}';

    protected $description = 'Apaga eventos de tempo real antigos (as telas só leem os últimos segundos)';

    public function handle(): int
    {
        $limit = now()->utc()->subMinutes((int) $this->option('minutes'))->format('Y-m-d H:i:s.u');
        $deleted = DB::table('realtime_events')->where('created_at', '<', $limit)->delete();
        $this->line("{$deleted} eventos apagados.");

        return self::SUCCESS;
    }
}
