<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments\Drivers;

use App\Services\Payments\Charge;
use App\Services\Payments\PaymentContext;
use App\Services\Payments\PaymentException;
use Illuminate\Http\Request;

/**
 * Cakto: o cliente paga no link de checkout do produto (checkout_url) e a
 * Cakto avisa por webhook (campo "secret" igual ao secret_key). A fatura é
 * localizada pela referência enviada no link (?ref=fatura) ou pelo e-mail.
 */
class CaktoDriver extends PaymentDriver
{
    protected string $label = 'Cakto';

    public array $methods = ['checkout'];

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        if (empty($c['checkout_url']) || ! filter_var($c['checkout_url'], FILTER_VALIDATE_URL)) {
            throw new PaymentException('Cakto: informe o link de checkout do produto na configuração do gateway.');
        }
        $url = $c['checkout_url'].(str_contains($c['checkout_url'], '?') ? '&' : '?').http_build_query(['ref' => $ctx->invoiceId, 'email' => $ctx->payerEmail, 'name' => $ctx->payerName]);

        return new Charge('cakto:'.$ctx->invoiceId, $url);
    }

    /** A Cakto não tem consulta pública por referência: o status vem do webhook validado. */
    public function status(array $c, string $id): string
    {
        return 'pending';
    }

    public function test(array $c): array
    {
        $this->need($c, ['secret_key' => 'a Secret Key do webhook', 'checkout_url' => 'o link de checkout']);

        return ['checkout_url' => $c['checkout_url']];
    }

    public function authenticate(Request $r, array $c): bool
    {
        return ! empty($c['secret_key']) && hash_equals((string) $c['secret_key'], (string) $r->input('secret', ''));
    }

    public function webhookIds(Request $r, array $c): array
    {
        return [];
    }

    /** Evento aprovado → [referência da fatura, e-mail do comprador]. */
    public function approved(Request $r): ?array
    {
        if (! in_array((string) $r->input('event'), ['purchase_approved', 'subscription_renewed'], true)) {
            return null;
        }
        $d = $r->input('data', []);

        return [
            'ref' => $d['refId'] ?? $d['ref'] ?? $d['utm_content'] ?? null,
            'email' => $d['customer']['email'] ?? null,
            'id' => (string) ($d['id'] ?? ''),
            'amount' => (float) ($d['amount'] ?? $d['baseAmount'] ?? 0),
        ];
    }
}
