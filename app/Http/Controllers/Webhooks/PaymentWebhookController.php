<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Http\Controllers\Controller;
use App\Services\Payments\Drivers\PayPalDriver;
use App\Services\Payments\PaymentManager;
use App\Services\Payments\PaymentWebhooks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * POST /api/webhooks/pagamentos/{gateway}[/{extra}]  avisos dos gateways
 *      ({extra} = id da empresa nas cobranças que ela faz aos seus clientes)
 * GET  /api/pagamentos/paypal/retorno                volta do PayPal (captura)
 */
class PaymentWebhookController extends Controller
{
    public function webhook(Request $request, PaymentWebhooks $webhooks, string $gateway, ?string $extra = null): JsonResponse
    {
        $result = $webhooks->receive($gateway, $request, $extra);

        return response()->json(['ok' => $result['ok'], 'message' => $result['message']], $result['status']);
    }

    public function paypalReturn(Request $request, PaymentManager $payments): RedirectResponse
    {
        $order = (string) $request->query('token', '');
        if (! preg_match('/^[A-Z0-9]{8,40}$/', $order) || ! DB::table('checkout_sessions')->where('gateway', 'paypal')->where('external_id', $order)->exists()) {
            return redirect()->away(PaymentManager::returnUrl('erro'));
        }
        try {
            $status = $payments->confirm('paypal', $order);
        } catch (Throwable $e) {
            report($e);
            $status = 'erro';
        }

        return redirect()->away(PaymentManager::returnUrl($status === 'paid' ? 'aprovado' : ($status === 'pending' ? 'pendente' : 'erro')));
    }
}
