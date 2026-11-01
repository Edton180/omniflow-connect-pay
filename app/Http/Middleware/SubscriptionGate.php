<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use App\Data\Viewer;
use App\Http\Controllers\Api\DataController;
use App\Support\Billing;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Empresa vencida e sem pagamento: o admin e os funcionários perdem o acesso às telas até a
 * fatura ser paga (resposta 402). Fica liberado só o necessário para pagar: ver a fatura,
 * escolher o gateway, pagar e enviar o comprovante.
 *
 * Os canais, webhooks, robôs e rotinas NÃO passam por aqui: as conexões seguem ativas e as
 * mensagens que chegam continuam sendo gravadas.
 */
class SubscriptionGate
{
    /** Funções que qualquer usuário da empresa bloqueada pode chamar. */
    private const OPEN_FUNCTIONS = ['app-settings', 'public-plans', 'billing-status', 'check-super-admin', 'system-settings'];

    /** Funções de pagamento: só o administrador da empresa. */
    private const PAY_FUNCTIONS = ['init-checkout', 'check-payment', 'manual-payment-webhook', 'payment-gateways'];

    /** Tabelas que a tela de pagamento lê (somente leitura). */
    private const READ_TABLES = ['invoices', 'tenants', 'user_roles', 'profiles', 'plans', 'landing_page_settings', 'system_settings'];

    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()) {
            return $next($request);
        }
        $viewer = Viewer::current();
        $tenant = Billing::viewerBlocked($viewer);
        if (! $tenant) {
            return $next($request);
        }
        $isAdmin = in_array($tenant, $viewer->adminTenantIds, true);

        $fn = $request->route('name');
        if (is_string($fn) && $request->is('api/functions/*')) {
            if (in_array($fn, self::OPEN_FUNCTIONS, true) || ($isAdmin && in_array($fn, self::PAY_FUNCTIONS, true))) {
                return $next($request);
            }
        }
        if ($request->is('api/data') && ($request->input('op') ?? 'select') === 'select'
            && in_array($request->input('table'), self::READ_TABLES, true)) {
            return $next($request);
        }
        if ($isAdmin && $request->is('api/storage/payment-proofs/upload')) {
            return $next($request);
        }

        return DataController::error(
            $isAdmin
                ? 'A assinatura da empresa venceu. Pague a fatura para liberar o acesso.'
                : 'A assinatura da empresa venceu. Peça ao administrador da empresa para regularizar o pagamento.',
            402,
            'payment_required'
        );
    }
}
