<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Finance\FinanceService;
use App\Services\Finance\OwnerAssistant;
use Illuminate\Console\Command;

/** Gera as contas fixas do mês, avisa no WhatsApp do dono as contas que vencem e manda o resumo do dia (uma vez por dia cada). */
class FinanceDaily extends Command
{
    protected $signature = 'finance:daily';

    protected $description = 'Gera as contas fixas do mês e manda o aviso de vencimento das contas a pagar';

    public function handle(FinanceService $finance, OwnerAssistant $assistant): int
    {
        $r = $finance->daily();
        $summaries = $assistant->dailySummaries();
        $this->info("{$r['tenants']} empresa(s), {$r['generated']} conta(s) fixa(s) gerada(s), {$r['alerts']} aviso(s) e {$summaries} resumo(s) do dia enviado(s).");

        return self::SUCCESS;
    }
}
