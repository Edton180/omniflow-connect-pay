<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;

/** Pagamento manual: Pix ou link próprio e envio de comprovante, aprovado pelo administrador. */
class ManualDriver extends PaymentDriver
{
    protected string $label = 'Pagamento manual';

    public array $methods = ['manual'];

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        return new Charge('manual:'.$ctx->invoiceId, $c['payment_link'] ?? null, raw: array_intersect_key($c, array_flip(['pix_key', 'pix_name', 'payment_link', 'instructions', 'notification_email'])));
    }

    public function status(array $c, string $id): string
    {
        return 'pending';
    }

    public function test(array $c): array
    {
        return ['ok' => ! empty($c['pix_key']) || ! empty($c['payment_link'])];
    }

    public function webhookIds(Request $r, array $c): array
    {
        return [];
    }
}
