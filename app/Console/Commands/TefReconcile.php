<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Tef\TefManager;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Conciliação do TEF: busca a liquidação do dia em cada adquirente, grava taxa,
 * valor líquido e data do crédito, e aponta as transações que o sistema aprovou
 * e a adquirente não confirmou. Ver docs/pdv/tef.md.
 */
class TefReconcile extends Command
{
    protected $signature = 'tef:reconcile {--data= : Dia a conciliar (AAAA-MM-DD). Padrão: ontem} {--empresa= : Só esta empresa}';

    protected $description = 'Concilia as transações do TEF com a liquidação das adquirentes';

    public function handle(TefManager $tef): int
    {
        $date = (string) ($this->option('data') ?: now()->subDay()->toDateString());
        $tenants = DB::table('tef_terminals')->when($this->option('empresa'), fn ($q) => $q->where('tenant_id', $this->option('empresa')))
            ->distinct()->pluck('tenant_id');
        $divergences = 0;
        foreach ($tenants as $tenantId) {
            $report = $tef->reconcile($tenantId, $date);
            foreach ($report['terminals'] as $line) {
                if ($line['error']) {
                    $this->warn("{$line['terminal']}: {$line['error']}");

                    continue;
                }
                $divergences += count($line['missing']);
                $this->line(sprintf(
                    '%s: %d transações, liquidadas %d, taxas R$ %s, divergências %d',
                    $line['terminal'], $line['count'], $line['settled'], number_format($line['fees'], 2, ',', '.'), count($line['missing'])
                ));
            }
        }
        $this->info("Conciliação de {$date} concluída. Divergências: {$divergences}.");

        return self::SUCCESS;
    }
}
