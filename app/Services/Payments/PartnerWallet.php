<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use App\Data\Schema;
use App\Data\Store;
use App\Support\Audit;
use Illuminate\Support\Facades\DB;

/**
 * Carteira pré-paga do parceiro (revenda, etapa 3).
 * No modo "meu gateway" o cliente paga direto ao parceiro, então a taxa da plataforma sai deste saldo.
 * Saldo zerado: o parceiro não cria clientes novos e, depois de GRACE_DAYS, os clientes dele são suspensos.
 * A recarga é uma fatura do próprio parceiro (metadata.kind = wallet_topup), paga no gateway da plataforma.
 */
class PartnerWallet
{
    public const TOPUP = 'wallet_topup';

    public const GRACE_DAYS = 7;

    public const MIN_TOPUP = 10.0;

    /** shortcut: limite fixo do aviso de saldo baixo; virar configuração do super admin se pedirem. */
    public const LOW_BALANCE = 50.0;

    /** A carteira vale para este parceiro? (modo "meu gateway" com taxa definida.) */
    public static function applies(object $partner): bool
    {
        return ($partner->partner_payout_mode ?? 'own_gateway') !== 'split' && (float) ($partner->partner_fee_percent ?? 0) > 0;
    }

    /** O parceiro está sem saldo (e por isso não cria clientes novos)? */
    public static function empty(object $partner): bool
    {
        return self::applies($partner) && (float) $partner->partner_wallet_balance <= 0;
    }

    public static function isTopup(object $invoice): bool
    {
        return (json_decode((string) ($invoice->metadata ?? ''), true)['kind'] ?? null) === self::TOPUP;
    }

    /** Fatura de recarga do parceiro, paga no gateway da plataforma. */
    public static function topupInvoice(string $partnerId, float $amount): array
    {
        return Store::system()->insert('invoices', [
            'tenant_id' => $partnerId,
            'amount' => round($amount, 2),
            'currency' => 'BRL',
            'status' => 'pending',
            'due_date' => now()->addDays(3),
            'description' => 'Recarga da carteira de revenda',
            'metadata' => ['kind' => self::TOPUP],
        ]);
    }

    /**
     * Chamado quando uma fatura é paga (na mesma transação). Recarga credita o saldo;
     * fatura de cliente de parceiro no modo "meu gateway" debita a taxa da plataforma.
     *
     * @return bool true quando a fatura era uma recarga (e não deve renovar a assinatura)
     */
    public static function onInvoicePaid(object $invoice): bool
    {
        if (self::isTopup($invoice)) {
            self::move($invoice->tenant_id, 'topup', (float) $invoice->amount, 'Recarga da carteira', $invoice->id);

            return true;
        }
        $partnerId = $invoice->billed_by_tenant_id ?? null;
        $partner = $partnerId ? DB::table('tenants')->where('id', $partnerId)->first() : null;
        if ($partner && self::applies($partner)) {
            $fee = round((float) $invoice->amount * (float) $partner->partner_fee_percent / 100, 2);
            $client = DB::table('tenants')->where('id', $invoice->tenant_id)->value('name');
            if ($fee > 0) {
                self::move($partner->id, 'fee', -$fee, "Taxa da plataforma ({$partner->partner_fee_percent}%) · {$client}", $invoice->id);
            }
        } else {
            self::recordSplitFee($invoice);
        }

        return false;
    }

    /**
     * Divisão automática: o gateway já separou a parte do parceiro; a parte da plataforma (taxa do
     * parceiro na hora do pagamento) fica anotada na fatura para os ganhos da revenda.
     */
    private static function recordSplitFee(object $invoice): void
    {
        $parentId = DB::table('tenants')->where('id', $invoice->tenant_id)->value('parent_tenant_id');
        $parent = $parentId ? DB::table('tenants')->where('id', $parentId)->first(['partner_payout_mode', 'partner_fee_percent']) : null;
        if (! $parent || ($parent->partner_payout_mode ?? null) !== 'split' || (float) $parent->partner_fee_percent <= 0) {
            return;
        }
        $meta = json_decode((string) DB::table('invoices')->where('id', $invoice->id)->value('metadata'), true) ?: [];
        $meta['partner_id'] = $parentId;
        $meta['platform_fee'] = round((float) $invoice->amount * (float) $parent->partner_fee_percent / 100, 2);
        DB::table('invoices')->where('id', $invoice->id)->update(['metadata' => json_encode($meta, JSON_UNESCAPED_UNICODE)]);
    }

    /**
     * Ganhos da plataforma com cada parceiro (taxa debitada da carteira + parte da divisão automática).
     *
     * @return array<string, array{month: float, total: float}>
     */
    public static function earnings(): array
    {
        $since = now()->utc()->startOfMonth()->format('Y-m-d H:i:s.u');
        $out = [];
        $add = function (string $partner, float $amount, bool $thisMonth) use (&$out) {
            $out[$partner] ??= ['month' => 0.0, 'total' => 0.0];
            $out[$partner]['total'] = round($out[$partner]['total'] + $amount, 2);
            if ($thisMonth) {
                $out[$partner]['month'] = round($out[$partner]['month'] + $amount, 2);
            }
        };
        foreach (DB::table('partner_wallet_entries')->where('kind', 'fee')->get(['tenant_id', 'amount', 'created_at']) as $e) {
            $add((string) $e->tenant_id, -(float) $e->amount, (string) $e->created_at >= $since);
        }
        // shortcut: lê as faturas pagas com taxa anotada em PHP; com muitas faturas, guardar a taxa numa coluna própria
        foreach (DB::table('invoices')->where('status', 'paid')->where('metadata', 'like', '%platform_fee%')->get(['metadata', 'paid_at']) as $inv) {
            $meta = json_decode((string) $inv->metadata, true) ?: [];
            if (! empty($meta['partner_id']) && isset($meta['platform_fee'])) {
                $add((string) $meta['partner_id'], (float) $meta['platform_fee'], (string) $inv->paid_at >= $since);
            }
        }

        return $out;
    }

    /** Ajuste manual do super admin (positivo ou negativo). */
    public static function adjust(string $partnerId, float $amount, string $reason, string $by): float
    {
        return DB::transaction(fn () => self::move($partnerId, 'adjustment', $amount, $reason, null, $by));
    }

    /** Lança no extrato e atualiza o saldo. Uma fatura gera no máximo um lançamento de cada tipo. */
    private static function move(string $partnerId, string $kind, float $amount, string $description, ?string $invoiceId = null, ?string $by = null): float
    {
        $partner = DB::table('tenants')->where('id', $partnerId)->lockForUpdate()->first();
        if ($invoiceId && DB::table('partner_wallet_entries')->where('invoice_id', $invoiceId)->where('kind', $kind)->exists()) {
            return (float) $partner->partner_wallet_balance;
        }
        $balance = round((float) $partner->partner_wallet_balance + $amount, 2);
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        DB::table('partner_wallet_entries')->insert([
            'id' => Schema::newId(), 'tenant_id' => $partnerId, 'kind' => $kind, 'amount' => round($amount, 2),
            'balance_after' => $balance, 'description' => mb_substr($description, 0, 255), 'invoice_id' => $invoiceId,
            'created_by' => $by, 'created_at' => $now,
        ]);
        $emptySince = $balance > 0 ? null : ($partner->partner_wallet_empty_since ?? $now);
        DB::table('tenants')->where('id', $partnerId)->update(['partner_wallet_balance' => $balance, 'partner_wallet_empty_since' => $emptySince, 'updated_at' => $now]);
        if ($balance > 0) {
            self::release($partnerId);
        }
        if ($by) {
            Audit::log('partner.wallet_adjusted', ['amount' => $amount, 'balance' => $balance, 'reason' => $description], 'tenants', $partnerId, $partnerId, $by);
        }

        return $balance;
    }

    /** Clientes suspensos pelo saldo voltam à situação de antes. */
    private static function release(string $partnerId): void
    {
        $clients = DB::table('tenants')->where('parent_tenant_id', $partnerId)->whereNotNull('wallet_suspended_status')->get(['id', 'wallet_suspended_status']);
        foreach ($clients as $c) {
            DB::table('tenants')->where('id', $c->id)->update(['wallet_suspended_status' => null, 'updated_at' => now()]);
            DB::table('tenants')->where('id', $c->id)->where('subscription_status', 'suspended')->update(['subscription_status' => $c->wallet_suspended_status]);
        }
    }

    /** Rotina de hora em hora: suspende os clientes de quem está sem saldo há mais de GRACE_DAYS. */
    public static function enforce(): int
    {
        $limit = now()->utc()->subDays(self::GRACE_DAYS)->format('Y-m-d H:i:s.u');
        $partners = DB::table('tenants')->where('is_partner', true)->where('partner_wallet_empty_since', '<=', $limit)->get();
        $n = 0;
        foreach ($partners as $p) {
            if (! self::empty($p)) {
                continue;
            }
            // Inclui quem voltou a ficar ativo (ex.: pagou a fatura) enquanto o parceiro segue sem saldo
            $clients = DB::table('tenants')->where('parent_tenant_id', $p->id)
                ->where(fn ($q) => $q->whereNull('subscription_status')->orWhere('subscription_status', '!=', 'suspended'))
                ->get(['id', 'subscription_status', 'wallet_suspended_status']);
            foreach ($clients as $c) {
                DB::table('tenants')->where('id', $c->id)->update(['wallet_suspended_status' => $c->wallet_suspended_status ?? ($c->subscription_status ?: 'active'), 'subscription_status' => 'suspended', 'updated_at' => now()]);
                $n++;
            }
        }

        return $n;
    }
}
