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
 * SumUp pela Checkouts API, no modo página hospedada: o cliente paga na página
 * da SumUp e o sistema nunca toca em dado de cartão.
 *
 * Documentação: https://developer.sumup.com/online-payments
 *
 * Decisão importante: a SumUp também aceita receber os dados do cartão pela API,
 * mas a própria documentação dela diz para não montar formulário que envie
 * cartão para a API. Então aqui só existe a página hospedada, que é o caminho
 * seguro e o que não exige certificação PCI do servidor.
 *
 * O que o cliente vê na página (cartão, Pix, boleto) é o que estiver habilitado
 * na conta SumUp do lojista.
 *
 * Configuração: api_key e merchant_code.
 */
class SumUpDriver extends PaymentDriver
{
    protected string $label = 'SumUp';

    /** A escolha da forma acontece na página da SumUp. */
    public array $methods = ['card'];

    public const BASE = 'https://api.sumup.com';

    private function api(array $c)
    {
        $this->need($c, ['api_key' => 'a chave de API', 'merchant_code' => 'o código do comerciante']);

        return $this->http()->withToken($c['api_key'])->baseUrl(self::BASE);
    }

    private function merchant(array $c): string
    {
        return rawurlencode((string) $c['merchant_code']);
    }

    public function charge(array $c, PaymentContext $ctx): Charge
    {
        // A SumUp recusa referência repetida (409 DUPLICATED_CHECKOUT), então a
        // referência leva a hora: a cobrança continua ligada à fatura pelo id.
        $reference = mb_substr($ctx->invoiceId.'-'.now()->format('ymdHis'), 0, 64);

        $o = $this->call(fn () => $this->api($c)->post('/v0.1/checkouts', array_filter([
            'checkout_reference' => $reference,
            'amount' => (float) $ctx->money(),
            'currency' => $ctx->currency ?: 'BRL',
            'merchant_code' => (string) $c['merchant_code'],
            'description' => mb_substr($ctx->description, 0, 200),
            // return_url é o aviso servidor a servidor; redirect_url é para onde o cliente volta.
            'return_url' => $ctx->webhookUrl,
            'redirect_url' => $ctx->returnUrl,
            'hosted_checkout' => ['enabled' => true],
            'valid_until' => $ctx->dueDate ? $ctx->dueDate.'T23:59:59Z' : null,
        ], fn ($v) => $v !== null && $v !== '')));

        $url = $o['hosted_checkout_url'] ?? null;
        if (! $url) {
            throw new PaymentException('SumUp: a cobrança foi criada mas a SumUp não devolveu o endereço da página de pagamento. Veja se a página hospedada está habilitada na conta.');
        }

        return new Charge(
            externalId: (string) $o['id'],
            checkoutUrl: (string) $url,
            expiresAt: $o['valid_until'] ?? null,
            raw: $o,
        );
    }

    public function status(array $c, string $externalId): string
    {
        $o = $this->call(fn () => $this->api($c)->get('/v0.1/checkouts/'.rawurlencode($externalId)));

        return match (mb_strtoupper((string) ($o['status'] ?? ''))) {
            'PAID' => 'paid',
            'FAILED' => 'failed',
            'EXPIRED' => 'expired',
            'REFUNDED' => 'refunded',
            default => 'pending',
        };
    }

    public function test(array $c): array
    {
        $methods = $this->call(fn () => $this->api($c)->get('/v0.1/merchants/'.$this->merchant($c).'/payment-methods'));
        $names = [];
        foreach (is_array($methods) ? $methods : [] as $m) {
            if (is_array($m) && ! empty($m['id'])) {
                $names[] = (string) $m['id'];
            }
        }

        return [
            'ok' => true,
            'message' => $names
                ? 'Conta SumUp em ordem. Formas habilitadas: '.implode(', ', $names).'.'
                : 'Conta SumUp em ordem.',
        ];
    }

    public function webhookIds(Request $request, array $c): array
    {
        // O aviso traz só {"event_type": "...", "id": "<checkout>"}: a situação é consultada depois.
        $id = (string) ($request->input('id') ?? '');

        return $id !== '' ? [$id] : [];
    }
}
