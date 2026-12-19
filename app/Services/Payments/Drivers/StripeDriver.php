<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;

/** Stripe Checkout (cartão e métodos ativos na conta). Configuração: secret_key, webhook_secret. */
class StripeDriver extends PaymentDriver
{
    protected string $label = 'Stripe';

    public array $methods = ['card'];

    private function api(array $c)
    {
        $this->need($c, ['secret_key' => 'a Secret Key']);

        return $this->http()->withToken($c['secret_key'])->asForm()->baseUrl('https://api.stripe.com/v1');
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $s = $this->call(fn () => $this->api($c)->post('/checkout/sessions', [
            'mode' => 'payment',
            'client_reference_id' => $ctx->invoiceId,
            'customer_email' => $ctx->payerEmail,
            'success_url' => $ctx->returnUrl,
            'cancel_url' => $ctx->returnUrl,
            'metadata' => ['invoice_id' => $ctx->invoiceId],
            'payment_intent_data' => ['metadata' => ['invoice_id' => $ctx->invoiceId]]
                // Revenda (divisão automática): Stripe Connect envia a parte do parceiro à conta conectada dele
                + ($ctx->split ? ['transfer_data' => ['destination' => $ctx->split['account'], 'amount' => (int) round($ctx->split['amount'] * 100)]] : []),
            'line_items' => [[
                'quantity' => 1,
                'price_data' => ['currency' => strtolower($ctx->currency), 'unit_amount' => $ctx->cents(), 'product_data' => ['name' => mb_substr($ctx->description, 0, 250)]],
            ]],
        ]));

        return new Charge($s['id'], $s['url'] ?? null, expiresAt: isset($s['expires_at']) ? date(DATE_ATOM, $s['expires_at']) : null, raw: $s);
    }

    public function status(array $c, string $id): string
    {
        $s = $this->call(fn () => $this->api($c)->get("/checkout/sessions/{$id}"));
        if (($s['payment_status'] ?? '') === 'paid' || ($s['payment_status'] ?? '') === 'no_payment_required') {
            return 'paid';
        }

        return ($s['status'] ?? '') === 'expired' ? 'expired' : 'pending';
    }

    public function test(array $c): array
    {
        $this->call(fn () => $this->api($c)->get('/balance'));

        return ['mode' => str_starts_with((string) $c['secret_key'], 'sk_test') ? 'teste' : 'produção'];
    }

    /** Stripe-Signature: t=...,v1=HMAC-SHA256("t.corpo", webhook_secret). */
    public function authenticate(Request $r, array $c): bool
    {
        if (empty($c['webhook_secret'])) {
            return true;
        }
        $parts = [];
        foreach (explode(',', (string) $r->header('Stripe-Signature', '')) as $kv) {
            [$k, $v] = array_pad(explode('=', $kv, 2), 2, '');
            $parts[$k][] = $v;
        }
        $t = $parts['t'][0] ?? '';
        if ($t === '' || abs(time() - (int) $t) > 600) {
            return false;
        }
        $expected = hash_hmac('sha256', $t.'.'.$r->getContent(), $c['webhook_secret']);
        foreach ($parts['v1'] ?? [] as $sig) {
            if (hash_equals($expected, $sig)) {
                return true;
            }
        }

        return false;
    }

    public function webhookIds(Request $r, array $c): array
    {
        $obj = $r->input('data.object', []);

        return str_starts_with((string) $r->input('type'), 'checkout.session.') && ! empty($obj['id']) ? [$obj['id']] : [];
    }
}
