<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Finance\FinanceService;
use Illuminate\Console\Command;

/** Gera as contas fixas do mês e avisa no WhatsApp do dono as contas a pagar que vencem (uma vez por dia). */
class FinanceDaily extends Command
{
    protected $signature = 'finance:daily';

    protected $description = 'Gera as contas fixas do mês e manda o aviso de vencimento das contas a pagar';

    public function handle(FinanceService $finance): int
    {
        $r = $finance->daily();
        $this->info("{$r['tenants']} empresa(s), {$r['generated']} conta(s) fixa(s) gerada(s), {$r['alerts']} aviso(s) enviado(s).");

        return self::SUCCESS;
    }
}
