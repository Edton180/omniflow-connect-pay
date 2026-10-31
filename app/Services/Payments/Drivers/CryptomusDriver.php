<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;

/** Cryptomus: pagamento em criptomoedas. Configuração: merchant_id, api_key. */
class CryptomusDriver extends PaymentDriver
{
    protected string $label = 'Cryptomus';

    public array $methods = ['crypto'];

    private function post(array $c, string $path, array $body): array
    {
        $this->need($c, ['merchant_id' => 'o Merchant ID', 'api_key' => 'a Payment API Key']);
        $json = json_encode($body, JSON_UNESCAPED_UNICODE);

        return $this->call(fn () => $this->http()->withHeaders([
            'merchant' => $c['merchant_id'],
            'sign' => md5(base64_encode($json).$c['api_key']),
        ])->withBody($json, 'application/json')->post('https://api.cryptomus.com/v1'.$path))['result'] ?? [];
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $r = $this->post($c, '/payment', [
            'amount' => $ctx->money(),
            'currency' => $ctx->currency,
            'order_id' => $ctx->invoiceId.'-'.time(),
            'url_callback' => $ctx->webhookUrl,
            'url_return' => $ctx->returnUrl,
            'url_success' => $ctx->returnUrl,
            'lifetime' => 43200,
        ]);

        return new Charge($r['uuid'], $r['url'] ?? null, expiresAt: isset($r['expired_at']) ? date(DATE_ATOM, (int) $r['expired_at']) : null, raw: $r);
    }

    public function status(array $c, string $id): string
    {
        $r = $this->post($c, '/payment/info', ['uuid' => $id]);

        return match ($r['payment_status'] ?? $r['status'] ?? '') {
            'paid', 'paid_over' => 'paid',
            'cancel', 'fail', 'system_fail' => 'failed',
            'refund_paid' => 'refunded',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $this->post($c, '/balance', []);

        return ['ok' => true];
    }

    /** sign = md5(base64(json sem "sign") + api_key). */
    public function authenticate(Request $r, array $c): bool
    {
        $data = $r->json()->all();
        $sign = (string) ($data['sign'] ?? '');
        unset($data['sign']);

        return $sign !== '' && hash_equals(md5(base64_encode(json_encode($data, JSON_UNESCAPED_UNICODE)).($c['api_key'] ?? '')), $sign);
    }

    public function webhookIds(Request $r, array $c): array
    {
        return array_filter([(string) $r->input('uuid', '')]);
    }
}
