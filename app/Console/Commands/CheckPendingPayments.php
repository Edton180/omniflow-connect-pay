<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Payments\CustomerCharges;
use App\Services\Payments\PaymentManager;
use Illuminate\Console\Command;

/**
 * Consulta nos gateways as cobranças pendentes (garante a baixa mesmo se um
 * webhook se perder): as faturas da plataforma e também as cobranças que cada
 * empresa faz aos seus clientes pelo gateway dela.
 */
class CheckPendingPayments extends Command
{
    protected $signature = 'payments:check-pending {--limit=50}';

    protected $description = 'Confere nos gateways as cobranças pendentes e baixa as faturas pagas';

    public function handle(PaymentManager $payments, CustomerCharges $charges): int
    {
        $limit = (int) $this->option('limit');
        $paid = $payments->pollPending($limit);
        $this->info("Faturas baixadas: {$paid}");

        $customer = $charges->pollPending($limit);
        $this->info("Cobranças de clientes baixadas: {$customer}");

        return self::SUCCESS;
    }
}
