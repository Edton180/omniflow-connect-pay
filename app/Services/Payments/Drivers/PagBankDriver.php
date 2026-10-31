<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;

/**
 * PagBank (PagSeguro) API de Pedidos: Pix com QR Code e Checkout PagBank para
 * cartão e boleto. Configuração: token, mode.
 */
class PagBankDriver extends PaymentDriver
{
    protected string $label = 'PagBank';

    private function api(array $c)
    {
        $this->need($c, ['token' => 'o token']);

        return $this->http()->withToken($c['token'])->baseUrl($this->sandbox($c) ? 'https://sandbox.api.pagseguro.com' : 'https://api.pagseguro.com');
    }

    private function customer(PaymentContext $ctx): array
    {
        $phone = self::digits($ctx->payerPhone);

        return array_filter([
            'name' => $ctx->payerName,
            'email' => $ctx->payerEmail,
            'tax_id' => $ctx->document('PagBank'),
            'phones' => strlen($phone) >= 12 ? [['country' => substr($phone, 0, 2), 'area' => substr($phone, 2, 2), 'number' => substr($phone, 4), 'type' => 'MOBILE']] : null,
        ]);
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        $items = [['reference_id' => $ctx->invoiceId, 'name' => mb_substr($ctx->description, 0, 64), 'quantity' => 1, 'unit_amount' => $ctx->cents()]];
        if ($ctx->method === 'pix') {
            $o = $this->call(fn () => $this->api($c)->post('/orders', [
                'reference_id' => $ctx->invoiceId,
                'customer' => $this->customer($ctx),
                'items' => $items,
                'qr_codes' => [['amount' => ['value' => $ctx->cents()], 'expiration_date' => now()->addDay()->format('Y-m-d\TH:i:sP')]],
                'notification_urls' => [$ctx->webhookUrl],
            ]));
            $qr = $o['qr_codes'][0] ?? [];
            $img = collect($qr['links'] ?? [])->firstWhere('rel', 'QRCODE.PNG')['href'] ?? null;

            return new Charge($o['id'], null, $qr['text'] ?? null, $img, expiresAt: $qr['expiration_date'] ?? null, raw: $o);
        }
        $chk = $this->call(fn () => $this->api($c)->post('/checkouts', [
            'reference_id' => $ctx->invoiceId,
            'customer' => $this->customer($ctx),
            'customer_modifiable' => true,
            'items' => $items,
            'payment_methods' => [['type' => 'CREDIT_CARD'], ['type' => 'PIX'], ['type' => 'BOLETO']],
            'redirect_url' => $ctx->returnUrl,
            'notification_urls' => [$ctx->webhookUrl],
            'payment_notification_urls' => [$ctx->webhookUrl],
        ]));
        $url = collect($chk['links'] ?? [])->firstWhere('rel', 'PAY')['href'] ?? null;

        return new Charge('chk:'.$chk['id'], $url, raw: $chk);
    }

    public function status(array $c, string $id): string
    {
        if (str_starts_with($id, 'chk:')) {
            return 'pending'; // o pedido nasce depois, com o mesmo reference_id
        }
        $o = $this->call(fn () => $this->api($c)->get("/orders/{$id}"));
        $st = collect($o['charges'] ?? [])->pluck('status')->all();

        return match (true) {
            in_array('PAID', $st, true) => 'paid',
            in_array('CANCELED', $st, true), in_array('DECLINED', $st, true) => 'failed',
            default => 'pending',
        };
    }

    /** reference_id (fatura) de um pedido. */
    public function invoiceOf(array $c, string $orderId): ?string
    {
        return $this->call(fn () => $this->api($c)->get("/orders/{$orderId}"))['reference_id'] ?? null;
    }

    public function test(array $c): array
    {
        $this->call(fn () => $this->api($c)->post('/public-keys', ['type' => 'card']));

        return ['mode' => $this->sandbox($c) ? 'sandbox' : 'produção'];
    }

    /** x-authenticity-token = sha256(token + "-" + corpo). */
    public function authenticate(Request $r, array $c): bool
    {
        $sig = (string) $r->header('x-authenticity-token', '');

        return $sig === '' || hash_equals(hash('sha256', ($c['token'] ?? '').'-'.$r->getContent()), $sig);
    }

    public function webhookIds(Request $r, array $c): array
    {
        $id = (string) $r->input('id', '');

        return str_starts_with($id, 'ORDE_') ? [$id] : [];
    }
}
