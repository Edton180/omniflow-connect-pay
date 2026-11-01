<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Apaga registros de auditoria mais antigos que OMNIFLOW_AUDIT_RETENTION_DAYS (padrão 365; 0 = nunca). */
class PruneAuditLogs extends Command
{
    protected $signature = 'audit:prune {--dias= : Sobrepõe a retenção configurada}';

    protected $description = 'Limpa a auditoria antiga conforme a retenção configurada';

    public function handle(): int
    {
        $days = (int) ($this->option('dias') ?? config('omniflow.audit_retention_days', 365));
        if ($days <= 0) {
            $this->line('Retenção ilimitada: nada removido.');

            return self::SUCCESS;
        }
        $total = 0;
        do {
            // em lotes, sem travar a tabela
            $n = DB::table('audit_logs')->where('created_at', '<', now()->utc()->subDays($days))->where('action', '<>', 'SYSTEM_RESET')->limit(5000)->delete();
            $total += $n;
        } while ($n === 5000);
        $this->info("Registros de auditoria removidos: {$total}");

        return self::SUCCESS;
    }
}
