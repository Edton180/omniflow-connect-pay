<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Payments\PaymentManager;
use Illuminate\Console\Command;

/** Consulta nos gateways as cobranças pendentes (garante a baixa mesmo se um webhook se perder). */
class CheckPendingPayments extends Command
{
    protected $signature = 'payments:check-pending {--limit=50}';

    protected $description = 'Confere nos gateways as cobranças pendentes e baixa as faturas pagas';

    public function handle(PaymentManager $payments): int
    {
        $paid = $payments->pollPending((int) $this->option('limit'));
        $this->info("Faturas baixadas: {$paid}");

        return self::SUCCESS;
    }
}
