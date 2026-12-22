<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Payments\PartnerWallet;
use App\Services\Payments\PixAutomatic;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Situação da assinatura de cada empresa.
 *
 * Empresa vencida e sem pagamento perde só o acesso às telas (admin e funcionários). Os canais
 * continuam conectados e as mensagens que chegam continuam sendo gravadas: ao pagar, tudo volta
 * como estava, sem precisar ler QR Code nem reconfigurar nada.
 */
class Billing
{
    /** Situações que bloqueiam o acesso às telas. */
    public const BLOCKED_STATUSES = ['expired', 'past_due', 'suspended'];

    /** A empresa está bloqueada por falta de pagamento? */
    public static function blocked(?string $tenantId): bool
    {
        if (! $tenantId) {
            return false;
        }
        $t = DB::table('tenants')->where('id', $tenantId)->first(['subscription_status', 'expiry_date']);

        return $t ? self::isBlocked($t->subscription_status, $t->expiry_date) : false;
    }

    public static function isBlocked(?string $status, ?string $expiry): bool
    {
        if (in_array($status, self::BLOCKED_STATUSES, true)) {
            return true;
        }
        if (! $expiry || in_array($status, ['lifetime', 'free'], true)) {
            return false;
        }

        return self::expiry($expiry)->addDays(max(0, (int) Settings::get('grace_days')))->isPast();
    }

    /** Todas as empresas do usuário estão bloqueadas? (Super Admin nunca é bloqueado.) */
    public static function viewerBlocked(Viewer $viewer): ?string
    {
        if ($viewer->isSuperAdmin || $viewer->isGuest() || ! $viewer->tenantIds) {
            return null;
        }
        $rows = DB::table('tenants')->whereIn('id', $viewer->tenantIds)->get(['id', 'subscription_status', 'expiry_date']);
        $first = null;
        foreach ($rows as $t) {
            if (! self::isBlocked($t->subscription_status, $t->expiry_date)) {
                return null;
            }
            $first ??= $t->id;
        }

        return $first;
    }

    /** Plano que a empresa usa (o da empresa ou o da última assinatura). */
    public static function plan(string $tenantId): ?object
    {
        $planId = DB::table('tenants')->where('id', $tenantId)->value('plan_id')
            ?: DB::table('subscriptions')->where('tenant_id', $tenantId)->orderByDesc('created_at')->value('plan_id');

        return $planId ? DB::table('plans')->where('id', $planId)->first() : null;
    }

    /** Fatura em aberto (pendente, vencida ou com comprovante em análise) mais antiga da empresa. */
    public static function openInvoice(string $tenantId): ?object
    {
        return DB::table('invoices')->where('tenant_id', $tenantId)
            ->whereIn('status', ['pending', 'overdue', 'pending_verification'])
            // A recarga da carteira do parceiro não é fatura da assinatura
            ->where(fn ($q) => $q->whereNull('metadata')->orWhere('metadata', 'not like', '%'.PartnerWallet::TOPUP.'%'))
            ->orderBy('due_date')->first();
    }

    /**
     * Garante uma fatura de renovação em aberto para a empresa e devolve o id dela.
     * Usa o plano informado ou o plano atual. Sem plano (ou plano gratuito) não gera nada.
     */
    public static function ensureRenewalInvoice(string $tenantId, ?string $planId = null): ?string
    {
        if ($open = self::openInvoice($tenantId)) {
            return $open->id;
        }
        $plan = $planId ? DB::table('plans')->where('id', $planId)->first() : self::plan($tenantId);
        if (! $plan || (float) $plan->price <= 0) {
            return null;
        }
        $tenant = DB::table('tenants')->where('id', $tenantId)->first(['expiry_date']);
        $sub = DB::table('subscriptions')->where('tenant_id', $tenantId)->where('plan_id', $plan->id)->orderByDesc('created_at')->first(['id']);
        $due = $tenant?->expiry_date && self::expiry($tenant->expiry_date)->isFuture() ? self::expiry($tenant->expiry_date) : now()->utc()->addDays(3);

        return Store::system()->insert('invoices', [
            'tenant_id' => $tenantId,
            'subscription_id' => $sub?->id,
            'amount' => $plan->price,
            'currency' => $plan->currency ?: 'BRL',
            'due_date' => $due->format('Y-m-d H:i:s.u'),
            'status' => 'pending',
            'description' => 'Renovação - '.$plan->name,
            'metadata' => [
                'plan_id' => $plan->id,
                'plan_name' => $plan->name,
                'billing_period' => $plan->billing_period,
                'auto_generated' => true,
            ],
        ])['id'];
    }

    /**
     * Rotina de cobrança (de hora em hora):
     *  - gera a fatura de renovação alguns dias antes do vencimento;
     *  - marca como vencidas as faturas que passaram da data;
     *  - marca a empresa como vencida quando passa do vencimento (+ tolerância).
     * Os canais NÃO são desligados.
     *
     * @return array{invoices:int, overdue:int, expired:int}
     */
    public static function run(): array
    {
        $out = ['invoices' => 0, 'overdue' => 0, 'expired' => 0];
        $now = now()->utc();

        $out['overdue'] = DB::table('invoices')->where('status', 'pending')
            ->where('due_date', '<', $now->format('Y-m-d H:i:s.u'))
            ->update(['status' => 'overdue', 'updated_at' => $now->format('Y-m-d H:i:s.u')]);

        $notice = $now->copy()->addDays(max(0, (int) Settings::get('renewal_notice_days')));
        $soon = DB::table('tenants')->whereNotNull('expiry_date')
            ->where('expiry_date', '<=', $notice->format('Y-m-d H:i:s.u'))
            ->whereNotIn('subscription_status', ['lifetime', 'free'])
            ->get(['id', 'subscription_status', 'expiry_date']);

        foreach ($soon as $t) {
            if (! self::openInvoice($t->id) && self::ensureRenewalInvoice($t->id)) {
                $out['invoices']++;
            }
            if (self::isBlocked(null, $t->expiry_date) && ! in_array($t->subscription_status, self::BLOCKED_STATUSES, true)) {
                Store::system()->update('tenants', $t->id, ['subscription_status' => 'expired']);
                DB::table('subscriptions')->where('tenant_id', $t->id)->where('status', 'active')
                    ->where('expires_at', '<', $now->format('Y-m-d H:i:s.u'))
                    ->update(['status' => 'expired', 'updated_at' => $now->format('Y-m-d H:i:s.u')]);
                $out['expired']++;
            }
        }

        $out['wallet_suspended'] = PartnerWallet::enforce();
        $out['pix_automatic'] = app(PixAutomatic::class)->schedule();

        return $out;
    }

    private static function expiry(string $value): Carbon
    {
        return Carbon::parse($value, 'UTC');
    }
}
