<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * PayPal Orders v2. O cliente aprova no PayPal e volta para
 * /api/pagamentos/paypal/retorno, onde o pagamento é capturado.
 * Configuração: client_id, client_secret, mode.
 */
class PayPalDriver extends PaymentDriver
{
    protected string $label = 'PayPal';

    public array $methods = ['card'];

    private function base(array $c): string
    {
        return $this->sandbox($c) ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
    }

    private function api(array $c)
    {
        $this->need($c, ['client_id' => 'o Client ID', 'client_secret' => 'o Client Secret']);
        $key = 'paypal_token_'.md5($c['client_id'].($c['mode'] ?? ''));
        $token = Cache::get($key);
        if (! $token) {
            $r = $this->call(fn () => $this->http()->asForm()->withBasicAuth($c['client_id'], $c['client_secret'])->post($this->base($c).'/v1/oauth2/token', ['grant_type' => 'client_credentials']));
            $token = $r['access_token'];
            Cache::put($key, $token, max(60, (int) ($r['expires_in'] ?? 3600) - 120));
        }

        return $this->http()->withToken($token)->baseUrl($this->base($c));
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $o = $this->call(fn () => $this->api($c)->post('/v2/checkout/orders', [
            'intent' => 'CAPTURE',
            'purchase_units' => [[
                'reference_id' => $ctx->invoiceId,
                'custom_id' => $ctx->invoiceId,
                'description' => mb_substr($ctx->description, 0, 127),
                'amount' => ['currency_code' => $ctx->currency, 'value' => $ctx->money()],
            ]],
            'payment_source' => ['paypal' => ['experience_context' => [
                'return_url' => url('/api/pagamentos/paypal/retorno'),
                'cancel_url' => $ctx->returnUrl,
                'user_action' => 'PAY_NOW',
                'shipping_preference' => 'NO_SHIPPING',
            ]]],
        ]));
        $url = collect($o['links'] ?? [])->firstWhere('rel', 'payer-action')['href'] ?? collect($o['links'] ?? [])->firstWhere('rel', 'approve')['href'] ?? null;

        return new Charge($o['id'], $url, raw: $o);
    }

    /** Captura uma ordem aprovada. */
    public function capture(array $c, string $orderId): string
    {
        try {
            $this->call(fn () => $this->api($c)->withBody('{}', 'application/json')->post("/v2/checkout/orders/{$orderId}/capture"));
        } catch (\App\Services\Payments\PaymentException $e) {
            // já capturada: segue para a consulta
            if (! str_contains($e->getMessage(), 'ORDER_ALREADY_CAPTURED') && ! str_contains($e->getMessage(), '422')) {
                throw $e;
            }
        }

        return $this->status($c, $orderId);
    }

    public function status(array $c, string $id): string
    {
        $o = $this->call(fn () => $this->api($c)->get("/v2/checkout/orders/{$id}"));
        if (($o['status'] ?? '') === 'APPROVED') {
            return 'approved';
        }

        return match ($o['status'] ?? '') {
            'COMPLETED' => 'paid',
            'VOIDED' => 'failed',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $this->api($c);

        return ['mode' => $this->sandbox($c) ? 'sandbox' : 'produção'];
    }

    public function webhookIds(Request $r, array $c): array
    {
        $res = $r->input('resource', []);
        $order = $res['supplementary_data']['related_ids']['order_id'] ?? (str_starts_with((string) $r->input('event_type'), 'CHECKOUT.ORDER') ? ($res['id'] ?? null) : null);

        return array_filter([(string) $order]);
    }
}
