<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Cashback do PDV: uma parte do valor da venda volta para o cliente como crédito da loja
 * (customer_credits, kind = cashback), usado depois na forma "Crédito de devolução".
 * Configuração por empresa em pdv_settings (também guarda a taxa de serviço das mesas).
 */
class LoyaltyService
{
    private const DEFAULTS = ['cashback_percent' => 0.0, 'cashback_min_purchase' => 0.0, 'cashback_notify' => false, 'service_fee_percent' => 0.0];

    public function settings(string $tenantId): array
    {
        $row = DB::table('pdv_settings')->where('tenant_id', $tenantId)->first();

        return $row ? [
            'cashback_percent' => (float) $row->cashback_percent,
            'cashback_min_purchase' => (float) $row->cashback_min_purchase,
            'cashback_notify' => (bool) $row->cashback_notify,
            'service_fee_percent' => (float) ($row->service_fee_percent ?? 0),
        ] : self::DEFAULTS;
    }

    public function save(string $tenantId, array $in): array
    {
        $percent = round((float) ($in['cashback_percent'] ?? 0), 2);
        $min = round((float) ($in['cashback_min_purchase'] ?? 0), 2);
        if ($percent < 0 || $percent > 50) {
            throw new InvalidArgumentException('O cashback deve ficar entre 0% e 50%.');
        }
        if ($min < 0) {
            throw new InvalidArgumentException('A compra mínima não pode ser negativa.');
        }
        $fee = round((float) ($in['service_fee_percent'] ?? 0), 2);
        if ($fee < 0 || $fee > 30) {
            throw new InvalidArgumentException('A taxa de serviço deve ficar entre 0% e 30%.');
        }
        $fields = ['cashback_percent' => $percent, 'cashback_min_purchase' => $min, 'cashback_notify' => ! empty($in['cashback_notify']), 'service_fee_percent' => $fee, 'updated_at' => now()];
        if (DB::table('pdv_settings')->where('tenant_id', $tenantId)->exists()) {
            DB::table('pdv_settings')->where('tenant_id', $tenantId)->update($fields);
        } else {
            DB::table('pdv_settings')->insert($fields + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'created_at' => now()]);
        }

        return $this->settings($tenantId);
    }

    /**
     * Gera (ou refaz) o cashback de uma venda concluída. A parte paga com crédito da loja não gera cashback.
     * Chamado dentro da transação da venda, depois que os créditos da venda foram apagados.
     */
    public function grant(string $tenantId, string $orderId, ?string $contactId, float $total, float $paidWithCredit, ?string $by): float
    {
        $s = $this->settings($tenantId);
        $base = round($total - $paidWithCredit, 2);
        if (! $contactId || $s['cashback_percent'] <= 0 || $base <= 0 || $base + 0.001 < $s['cashback_min_purchase']) {
            return 0.0;
        }
        $amount = round($base * $s['cashback_percent'] / 100, 2);
        if ($amount <= 0) {
            return 0.0;
        }
        $number = DB::table('service_orders')->where('id', $orderId)->value('order_number');
        DB::table('customer_credits')->insert([
            'id' => Schema::newId(), 'tenant_id' => $tenantId, 'contact_id' => $contactId, 'amount' => $amount, 'kind' => 'cashback',
            'service_order_id' => $orderId, 'description' => 'Cashback da venda Nº '.$number, 'created_by' => $by, 'created_at' => now(),
        ]);

        return $amount;
    }

    /** Devolução: tira do cliente o cashback da parte devolvida. */
    public function reverse(object $order, string $returnId, float $returned, ?string $by): float
    {
        $cashback = (float) DB::table('customer_credits')->where('service_order_id', $order->id)->whereNull('sale_return_id')->where('kind', 'cashback')->sum('amount');
        if ($cashback <= 0 || (float) $order->total_value <= 0 || ! $order->contact_id) {
            return 0.0;
        }
        $amount = round(min($cashback, $cashback * $returned / (float) $order->total_value), 2);
        if ($amount > 0) {
            DB::table('customer_credits')->insert([
                'id' => Schema::newId(), 'tenant_id' => $order->tenant_id, 'contact_id' => $order->contact_id, 'amount' => -$amount, 'kind' => 'cashback',
                'service_order_id' => $order->id, 'sale_return_id' => $returnId, 'description' => 'Cashback estornado na devolução da venda Nº '.$order->order_number,
                'created_by' => $by, 'created_at' => now(),
            ]);
        }

        return $amount;
    }
}
