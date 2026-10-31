<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;

/** Pagar.me (API v5): Pix, boleto e checkout para cartão. Configuração: secret_key. */
class PagarmeDriver extends PaymentDriver
{
    protected string $label = 'Pagar.me';

    private function api(array $c)
    {
        $this->need($c, ['secret_key' => 'a Secret Key']);

        return $this->http()->withBasicAuth($c['secret_key'], '')->baseUrl('https://api.pagar.me/core/v5');
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $doc = $ctx->method === 'card' ? $ctx->payerDocument : $ctx->document('Pagar.me');
        $phone = self::digits($ctx->payerPhone);
        $payment = match ($ctx->method) {
            'pix' => ['payment_method' => 'pix', 'pix' => ['expires_in' => 86400]],
            'boleto' => ['payment_method' => 'boleto', 'boleto' => ['due_at' => $ctx->dueDate.'T23:59:59Z', 'instructions' => 'Pagamento da fatura OmniFlow']],
            default => ['payment_method' => 'checkout', 'checkout' => [
                'expires_in' => 2880, 'accepted_payment_methods' => ['credit_card', 'pix', 'boleto'],
                'success_url' => $ctx->returnUrl, 'customer_editable' => true, 'billing_address_editable' => true, 'skip_checkout_success_page' => false,
                'boleto' => ['due_at' => $ctx->dueDate.'T23:59:59Z'], 'pix' => ['expires_in' => 86400],
            ]],
        };
        $o = $this->call(fn () => $this->api($c)->post('/orders', [
            'code' => $ctx->invoiceId,
            'items' => [['amount' => $ctx->cents(), 'description' => mb_substr($ctx->description, 0, 250), 'quantity' => 1, 'code' => substr($ctx->invoiceId, 0, 50)]],
            'customer' => array_filter([
                'name' => $ctx->payerName,
                'email' => $ctx->payerEmail,
                'document' => $doc,
                'type' => strlen((string) $doc) === 14 ? 'company' : 'individual',
                'phones' => strlen($phone) >= 12 ? ['mobile_phone' => ['country_code' => substr($phone, 0, 2), 'area_code' => substr($phone, 2, 2), 'number' => substr($phone, 4)]] : null,
            ]),
            'payments' => [$payment],
            'closed' => $ctx->method !== 'card',
        ]));
        $tx = $o['charges'][0]['last_transaction'] ?? [];

        return new Charge(
            $o['id'],
            $o['checkouts'][0]['payment_url'] ?? null,
            $tx['qr_code'] ?? null,
            $tx['qr_code_url'] ?? null,
            $tx['pdf'] ?? $tx['url'] ?? null,
            $tx['line'] ?? null,
            $tx['expires_at'] ?? null,
            $o,
        );
    }

    public function status(array $c, string $id): string
    {
        $o = $this->call(fn () => $this->api($c)->get("/orders/{$id}"));

        return match ($o['status'] ?? '') {
            'paid' => 'paid',
            'canceled', 'failed' => 'failed',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $this->call(fn () => $this->api($c)->get('/orders', ['size' => 1]));

        return ['mode' => str_starts_with((string) $c['secret_key'], 'sk_test') ? 'teste' : 'produção'];
    }

    public function webhookIds(Request $r, array $c): array
    {
        $type = (string) $r->input('type');
        $data = $r->input('data', []);
        $id = str_starts_with($type, 'order.') ? ($data['id'] ?? null) : ($data['order']['id'] ?? null);

        return array_filter([(string) $id]);
    }
}
