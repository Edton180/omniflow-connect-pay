<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Data\Schema;
use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Asaas: Pix, boleto e cartão (fatura do Asaas). Configuração: api_key, mode, webhook_token. */
class AsaasDriver extends PaymentDriver
{
    protected string $label = 'Asaas';

    private function api(array $c)
    {
        $this->need($c, ['api_key' => 'a API Key']);

        return $this->http()->withHeaders(['access_token' => $c['api_key'], 'User-Agent' => 'OmniFlow'])
            ->baseUrl($this->sandbox($c) ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3');
    }

    private function customer(array $c, PaymentContext $ctx, string $tenantId): string
    {
        $env = $this->sandbox($c) ? 'asaas_sandbox' : 'asaas';
        if ($ctx->tenantId) {
            // Cobrança da empresa ao cliente dela: um cadastro por pagador e por conta Asaas
            // (a conta é da empresa, não da plataforma)
            $payer = $ctx->payerDocument ?: ($ctx->payerEmail.'|'.$ctx->payerName);
            $env .= ':cli:'.substr(hash('sha256', ($c['api_key'] ?? '').'|'.$payer), 0, 32);
        }
        $saved = DB::table('gateway_customers')->where('tenant_id', $tenantId)->where('gateway', $env)->value('gateway_customer_id');
        if ($saved) {
            return $saved;
        }
        $res = $this->call(fn () => $this->api($c)->post('/customers', array_filter([
            'name' => $ctx->payerName,
            'cpfCnpj' => $ctx->document('Asaas'),
            'email' => $ctx->payerEmail,
            'mobilePhone' => $ctx->payerPhone,
            'externalReference' => $ctx->tenantId ? null : $tenantId,
            'notificationDisabled' => true,
        ])));
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        DB::table('gateway_customers')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'gateway' => $env, 'gateway_customer_id' => $res['id'], 'customer_data' => json_encode(['name' => $ctx->payerName]), 'created_at' => $now, 'updated_at' => $now]);

        return $res['id'];
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $tenantId = (string) ($ctx->tenantId ?: DB::table('invoices')->where('id', $ctx->invoiceId)->value('tenant_id'));
        $billing = ['pix' => 'PIX', 'boleto' => 'BOLETO', 'card' => 'CREDIT_CARD'][$ctx->method] ?? 'UNDEFINED';
        $p = $this->call(fn () => $this->api($c)->post('/payments', [
            'customer' => $this->customer($c, $ctx, $tenantId),
            'billingType' => $billing,
            'value' => round($ctx->amount, 2),
            'dueDate' => $ctx->dueDate,
            'description' => mb_substr($ctx->description, 0, 500),
            'externalReference' => $ctx->invoiceId,
            // Revenda (divisão automática): a parte do parceiro vai para a carteira Asaas dele; o resto fica na plataforma
            ...($ctx->split ? ['split' => [['walletId' => $ctx->split['account'], 'percentualValue' => round($ctx->split['percent'], 4)]]] : []),
        ]));
        $pixCode = $pixImage = null;
        if ($billing === 'PIX') {
            $qr = $this->call(fn () => $this->api($c)->get("/payments/{$p['id']}/pixQrCode"));
            $pixCode = $qr['payload'] ?? null;
            $pixImage = isset($qr['encodedImage']) ? 'data:image/png;base64,'.$qr['encodedImage'] : null;
        }

        return new Charge($p['id'], $p['invoiceUrl'] ?? null, $pixCode, $pixImage, $p['bankSlipUrl'] ?? null, null, $p['dueDate'] ?? null, $p);
    }

    public function status(array $c, string $id): string
    {
        $p = $this->call(fn () => $this->api($c)->get("/payments/{$id}"));

        return match ($p['status'] ?? '') {
            'RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH' => 'paid',
            'REFUNDED', 'REFUND_REQUESTED', 'CHARGEBACK_REQUESTED' => 'refunded',
            'OVERDUE' => 'expired',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $r = $this->call(fn () => $this->api($c)->get('/myAccount'));

        return ['name' => $r['name'] ?? $r['company'] ?? null, 'email' => $r['email'] ?? null];
    }

    public function authenticate(Request $r, array $c): bool
    {
        return empty($c['webhook_token']) || hash_equals((string) $c['webhook_token'], (string) $r->header('asaas-access-token', ''));
    }

    public function webhookIds(Request $r, array $c): array
    {
        return array_filter([(string) $r->input('payment.id')]);
    }
}
