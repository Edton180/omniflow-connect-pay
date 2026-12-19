<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Support\Billing;
use App\Support\Settings;
use App\Services\Payments\PaymentManager;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * billing-status: situação da assinatura da empresa do usuário (tela "Pagamento necessário").
 *
 *  {action?: "status"}            situação, faturas em aberto e planos (gera a fatura de renovação se faltar)
 *  {action: "choose-plan", plan_id}  o admin escolhe o plano da renovação (empresa sem plano ou trocando)
 */
class BillingStatus extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $tenantId = $this->tenant($request, $viewer);
        if (! $tenantId) {
            return ['success' => true, 'blocked' => false, 'tenant' => null];
        }
        $isAdmin = $viewer->isSuperAdmin || $viewer->isAdminOf($tenantId);

        if ($request->input('action') === 'choose-plan') {
            if (! $isAdmin) {
                $this->fail('Apenas o administrador da empresa pode escolher o plano.', 403);
            }
            $this->choosePlan($tenantId, (string) $request->input('plan_id', ''));
        }

        $blocked = ! $viewer->isSuperAdmin && Billing::blocked($tenantId);
        // Revenda: cliente suspenso porque o parceiro está sem saldo na carteira (não é fatura do cliente)
        $partnerHold = $blocked && DB::table('tenants')->where('id', $tenantId)->whereNotNull('wallet_suspended_status')->exists();
        // Empresa bloqueada sem fatura em aberto: o admin já encontra a fatura pronta para pagar
        if ($blocked && ! $partnerHold && $isAdmin && ! Billing::openInvoice($tenantId)) {
            Billing::ensureRenewalInvoice($tenantId);
        }

        $tenant = DB::table('tenants')->where('id', $tenantId)->first(['id', 'name', 'subscription_status', 'expiry_date', 'plan_id']);
        $plan = Billing::plan($tenantId);
        $invoices = DB::table('invoices')->where('tenant_id', $tenantId)
            ->whereIn('status', ['pending', 'overdue', 'pending_verification'])
            ->orderBy('due_date')
            ->get(['id', 'description', 'amount', 'currency', 'status', 'due_date', 'proof_file_url', 'proof_submitted_at', 'metadata'])
            ->map(function ($i) {
                $meta = json_decode((string) $i->metadata, true) ?: [];

                return [
                    'id' => $i->id,
                    'description' => $i->description,
                    'amount' => (float) $i->amount,
                    'currency' => $i->currency ?: 'BRL',
                    'status' => $i->status,
                    'due_date' => $i->due_date,
                    'in_review' => (bool) $i->proof_file_url,
                    'rejection_reason' => ! $i->proof_file_url ? ($meta['proof_rejection_reason'] ?? null) : null,
                ];
            })->all();

        $admins = $isAdmin ? [] : DB::table('user_roles')->join('profiles', 'profiles.id', '=', 'user_roles.user_id')
            ->where('user_roles.tenant_id', $tenantId)->where('user_roles.role', 'tenant_admin')
            ->limit(3)->pluck('profiles.full_name')->filter()->values()->all();

        return [
            'success' => true,
            'blocked' => $blocked,
            'partner_hold' => $partnerHold,
            'is_admin' => $isAdmin,
            'grace_days' => (int) Settings::get('grace_days'),
            'tenant' => $tenant ? ['id' => $tenant->id, 'name' => $tenant->name, 'subscription_status' => $tenant->subscription_status, 'expiry_date' => $tenant->expiry_date] : null,
            'plan' => $plan ? ['id' => $plan->id, 'name' => $plan->name, 'price' => (float) $plan->price, 'currency' => $plan->currency, 'billing_period' => $plan->billing_period] : null,
            'plans' => $isAdmin ? self::plansQuery($tenantId)->where('price', '>', 0)->orderBy('price')
                ->get(['id', 'name', 'description', 'price', 'currency', 'billing_period'])->all() : [],
            'invoices' => $invoices,
            'admins' => $admins,
        ];
    }

    private function tenant(Request $request, Viewer $viewer): ?string
    {
        $asked = (string) $request->input('tenant_id', '');
        if ($asked !== '') {
            if (! $viewer->canAccessTenant($asked)) {
                $this->fail('Empresa não encontrada.', 404);
            }

            return $asked;
        }

        return Billing::viewerBlocked($viewer) ?? ($viewer->adminTenantIds[0] ?? $viewer->tenantIds[0] ?? null);
    }

    /** Planos que a empresa pode assinar: os do parceiro dela (revenda) ou os da plataforma. */
    private static function plansQuery(string $tenantId): \Illuminate\Database\Query\Builder
    {
        $owner = PaymentManager::billingOwner($tenantId);
        $q = DB::table('plans')->where('is_active', true);

        return $owner !== null ? $q->where('tenant_id', $owner) : $q->whereNull('tenant_id');
    }

    private function choosePlan(string $tenantId, string $planId): void
    {
        $plan = self::plansQuery($tenantId)->where('id', $planId)->first();
        if (! $plan || (float) $plan->price <= 0) {
            $this->fail('Plano não encontrado.');
        }
        $open = Billing::openInvoice($tenantId);
        if ($open) {
            if ($open->proof_file_url) {
                $this->fail('Já existe um comprovante em análise para a fatura em aberto. Aguarde a conferência.');
            }
            $meta = json_decode((string) $open->metadata, true) ?: [];
            if (($meta['plan_id'] ?? null) === $plan->id) {
                return;
            }
            Store::system()->update('invoices', $open->id, ['status' => 'cancelled', 'metadata' => $meta + ['cancelled_reason' => 'Plano trocado na renovação']]);
        }
        Billing::ensureRenewalInvoice($tenantId, $plan->id);
    }
}
