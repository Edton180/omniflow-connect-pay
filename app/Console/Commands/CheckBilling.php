<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Support\Billing;
use Illuminate\Console\Command;

/**
 * Cobrança das empresas: gera a fatura de renovação antes do vencimento, marca faturas vencidas
 * e bloqueia o acesso às telas das empresas vencidas. Os canais continuam conectados.
 */
class CheckBilling extends Command
{
    protected $signature = 'billing:check';

    protected $description = 'Gera faturas de renovação e bloqueia o acesso das empresas vencidas (sem desconectar os canais)';

    public function handle(): int
    {
        $r = Billing::run();
        $this->info("Faturas de renovação geradas: {$r['invoices']} | faturas vencidas: {$r['overdue']} | empresas bloqueadas: {$r['expired']}");

        return self::SUCCESS;
    }
}
