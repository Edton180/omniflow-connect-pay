<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Financeiro, parte 3: ficha financeira do cliente (parcelas, atrasos com multa e juros, compras,
 * limite e crédito na loja) e o cálculo do valor atualizado de uma parcela vencida.
 */
class CustomerSheetService
{
    /**
     * Valor da parcela com multa (uma vez) e juros ao mês proporcionais aos dias de atraso.
     * O mesmo cálculo está em src/pages/AccountsReceivable.tsx (updatedAmount), para a lista.
     */
    public static function updatedAmount(float $amount, string $due, string $today, float $feePercent, float $interestMonthPercent): float
    {
        $days = $due < $today ? CarbonImmutable::parse($due)->diffInDays(CarbonImmutable::parse($today)) : 0;
        if ($days <= 0) {
            return round($amount, 2);
        }

        return round($amount + $amount * $feePercent / 100 + $amount * $interestMonthPercent / 100 / 30 * $days, 2);
    }

    public function sheet(string $tenantId, string $contactId): array
    {
        $contact = DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->first(['id', 'name', 'phone', 'email', 'credit_limit']);
        if (! $contact) {
            throw new \InvalidArgumentException('Cliente não encontrado.');
        }
        $today = now((string) config('app.business_timezone', 'America/Sao_Paulo'))->toDateString();
        $s = DB::table('finance_settings')->where('tenant_id', $tenantId)->first();
        $fee = (float) ($s->late_fee_percent ?? 0);
        $interest = (float) ($s->late_interest_percent ?? 0);

        $receivables = DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('contact_id', $contactId)
            ->where('status', '!=', 'cancelled')->orderBy('due_date')->limit(500)->get()
            ->map(function ($r) use ($today, $fee, $interest) {
                $r = (array) $r;
                $open = in_array($r['status'], ['pending', 'overdue'], true);
                $r['late_days'] = $open && $r['due_date'] < $today ? CarbonImmutable::parse($r['due_date'])->diffInDays(CarbonImmutable::parse($today)) : 0;
                $r['updated_amount'] = $open ? self::updatedAmount((float) $r['amount'], $r['due_date'], $today, $fee, $interest) : (float) $r['amount'];

                return array_intersect_key($r, array_flip(['id', 'service_order_id', 'installment_number', 'total_installments', 'amount', 'due_date', 'status', 'paid_at', 'payment_method', 'description', 'late_days', 'updated_amount']));
            });
        $open = $receivables->whereIn('status', ['pending', 'overdue']);
        $late = $open->where('late_days', '>', 0);

        $sales = DB::table('service_orders')->where('tenant_id', $tenantId)->where('contact_id', $contactId)->whereIn('status', ['completed', 'delivered']);
        $credit = round((float) DB::table('customer_credits')->where('tenant_id', $tenantId)->where('contact_id', $contactId)->sum('amount'), 2);
        $limit = $contact->credit_limit === null ? null : (float) $contact->credit_limit;
        $openTotal = round((float) $open->sum('amount'), 2);

        return [
            'contact' => ['id' => $contact->id, 'name' => $contact->name, 'phone' => $contact->phone, 'email' => $contact->email],
            'late_fee_percent' => $fee,
            'late_interest_percent' => $interest,
            'totals' => [
                'open' => $openTotal,
                'late' => round((float) $late->sum('amount'), 2),
                'late_updated' => round((float) $late->sum('updated_amount'), 2),
                'late_count' => $late->count(),
                'max_late_days' => (int) $late->max('late_days'),
                'paid' => round((float) $receivables->where('status', 'paid')->sum('amount'), 2),
                'credit_limit' => $limit,
                'available' => $limit === null ? null : round(max(0, $limit - $openTotal), 2),
                'store_credit' => $credit,
                'sales_count' => (clone $sales)->count(),
                'sales_total' => round((float) (clone $sales)->sum('total_value'), 2),
                'last_sale_at' => (clone $sales)->max('created_at'),
            ],
            'receivables' => $receivables->values()->all(),
            'sales' => (clone $sales)->orderByDesc('created_at')->limit(20)->get(['id', 'order_number', 'title', 'status', 'total_value', 'created_at'])->map(fn ($r) => (array) $r)->all(),
        ];
    }
}
