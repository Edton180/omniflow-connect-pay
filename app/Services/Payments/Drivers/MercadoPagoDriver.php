<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Mercado Pago: Pix direto (QR Code) e Checkout Pro para cartão e boleto.
 * Configuração: access_token, public_key.
 */
class MercadoPagoDriver extends PaymentDriver
{
    protected string $label = 'Mercado Pago';

    private function api(array $c)
    {
        $this->need($c, ['access_token' => 'o Access Token']);

        return $this->http()->withToken($c['access_token'])->baseUrl('https://api.mercadopago.com');
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        if ($ctx->method === 'pix') {
            $doc = $ctx->payerDocument;
            $p = $this->call(fn () => $this->api($c)->withHeaders(['X-Idempotency-Key' => (string) Str::uuid()])->post('/v1/payments', array_filter([
                'transaction_amount' => round($ctx->amount, 2),
                'description' => mb_substr($ctx->description, 0, 250),
                'payment_method_id' => 'pix',
                'external_reference' => $ctx->invoiceId,
                'notification_url' => $ctx->webhookUrl,
                'date_of_expiration' => now()->addDay()->format('Y-m-d\TH:i:s.vP'),
                'payer' => array_filter([
                    'email' => $ctx->payerEmail,
                    'first_name' => $ctx->payerName,
                    'identification' => $doc ? ['type' => strlen($doc) === 14 ? 'CNPJ' : 'CPF', 'number' => $doc] : null,
                ]),
            ])));
            $t = $p['point_of_interaction']['transaction_data'] ?? [];

            return new Charge((string) $p['id'], $t['ticket_url'] ?? null, $t['qr_code'] ?? null,
                isset($t['qr_code_base64']) ? 'data:image/png;base64,'.$t['qr_code_base64'] : null, null, null, $p['date_of_expiration'] ?? null, $p);
        }

        $pref = $this->call(fn () => $this->api($c)->post('/checkout/preferences', [
            'items' => [['id' => $ctx->invoiceId, 'title' => mb_substr($ctx->description, 0, 250), 'quantity' => 1, 'unit_price' => round($ctx->amount, 2), 'currency_id' => $ctx->currency]],
            'payer' => ['email' => $ctx->payerEmail, 'name' => $ctx->payerName],
            'external_reference' => $ctx->invoiceId,
            'notification_url' => $ctx->webhookUrl,
            'back_urls' => ['success' => $ctx->returnUrl, 'pending' => $ctx->returnUrl, 'failure' => $ctx->returnUrl],
            'auto_return' => 'approved',
            'statement_descriptor' => 'OMNIFLOW',
        ]));
        $url = $this->sandbox($c) ? ($pref['sandbox_init_point'] ?? $pref['init_point']) : $pref['init_point'];

        // A preferência não é o pagamento: a confirmação vem pelo external_reference
        return new Charge('pref:'.$pref['id'], $url, raw: $pref);
    }

    public function status(array $c, string $id): string
    {
        if (str_starts_with($id, 'pref:')) {
            return 'pending';
        }
        $p = $this->call(fn () => $this->api($c)->get("/v1/payments/{$id}"));

        return match ($p['status'] ?? '') {
            'approved' => 'paid',
            'refunded', 'charged_back' => 'refunded',
            'rejected', 'cancelled' => 'failed',
            default => 'pending',
        };
    }

    /** Fatura do pagamento (para pagamentos do Checkout Pro). */
    public function invoiceOf(array $c, string $paymentId): ?string
    {
        return $this->call(fn () => $this->api($c)->get("/v1/payments/{$paymentId}"))['external_reference'] ?? null;
    }

    public function test(array $c): array
    {
        $r = $this->call(fn () => $this->api($c)->get('/users/me'));

        return ['name' => $r['nickname'] ?? null, 'email' => $r['email'] ?? null];
    }

    public function webhookIds(Request $r, array $c): array
    {
        $type = $r->input('type') ?? $r->input('topic') ?? $r->query('topic') ?? $r->query('type');
        if ($type && ! in_array($type, ['payment', 'payment.created', 'payment.updated'], true)) {
            return [];
        }

        return array_filter([(string) ($r->input('data.id') ?? $r->query('data_id') ?? $r->query('id') ?? '')]);
    }
}
