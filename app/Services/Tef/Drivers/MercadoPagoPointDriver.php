<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef\Drivers;

use App\Services\Tef\TefException;
use App\Services\Tef\TefRequest;
use App\Services\Tef\TefResult;

/**
 * Mercado Pago Point pela Orders API: o sistema cria o pedido e a maquininha do
 * lojista acende sozinha, pela internet. Nada é instalado no caixa.
 *
 * Documentação: https://www.mercadopago.com.br/developers/pt/reference/orders/online-payments/create-order/post
 *
 * O que a API permite e o que não permite:
 * - O valor vai como texto decimal em reais ("24.00"), não em centavos.
 * - O número de parcelas é escolhido na própria maquininha pelo cliente; o
 *   sistema lê de volta quantas foram. Por isso a venda manda só o total.
 * - Cancelar depois que o pedido chegou à maquininha exige o cabeçalho
 *   x-allow-cancelable-status: at_terminal.
 * - O estorno vale por 90 dias.
 */
final class MercadoPagoPointDriver extends TefDriver
{
    public string $label = 'Mercado Pago Point';

    public array $methods = ['credit', 'debit'];

    public array $capabilities = ['cancel', 'refund', 'undo', 'reprint', 'installments'];

    public const BASE = 'https://api.mercadopago.com';

    /** Status do pedido na Orders API, traduzidos para os nossos. */
    public const STATUS_MAP = [
        'created' => 'pending',
        'at_terminal' => 'pending',
        'action_required' => 'pending',
        'processing' => 'pending',
        'processed' => 'approved',
        'failed' => 'declined',
        'rejected' => 'declined',
        'expired' => 'expired',
        'canceled' => 'cancelled',
        'cancelled' => 'cancelled',
        'refunded' => 'cancelled',
    ];

    public array $fields = [
        ['key' => 'access_token', 'label' => 'Access token da conta Mercado Pago', 'type' => 'password', 'secret' => true, 'required' => true,
            'help' => 'Em Suas integrações > a aplicação > Credenciais de produção.'],
        ['key' => 'external_id', 'label' => 'Terminal ID da maquininha', 'type' => 'text', 'secret' => false, 'required' => true,
            'help' => 'O código do aparelho, como NEWLAND_N950__N950NCF123456789. O botão Testar lista os aparelhos da conta.'],
        ['key' => 'imprimir_na_maquininha', 'label' => 'Imprimir o comprovante na maquininha', 'type' => 'bool', 'secret' => false, 'default' => false,
            'help' => 'Desligado, o comprovante sai na impressora do caixa junto com o cupom.'],
    ];

    public function start(array $config, TefRequest $req): TefResult
    {
        $terminal = $this->terminalId($config);
        $body = [
            'type' => 'point',
            'external_reference' => mb_substr($req->idempotencyKey, 0, 64),
            'description' => mb_substr($req->description ?: 'Venda no PDV', 0, 120),
            'transactions' => ['payments' => [['amount' => number_format($req->amount, 2, '.', '')]]],
            'config' => [
                'point' => [
                    'terminal_id' => $terminal,
                    'print_on_terminal' => ! empty($config['imprimir_na_maquininha']),
                ],
                'payment_method' => ['default_type' => $req->method === 'debit' ? 'debit_card' : 'credit_card'],
            ],
        ];

        $json = $this->call(fn () => $this->request($config)
            ->withHeaders(['X-Idempotency-Key' => $req->idempotencyKey])
            ->post(self::BASE.'/v1/orders', $body));

        return $this->read($json, $req->method, 'Siga na maquininha: '.$this->label.'.');
    }

    public function status(array $config, object $tx): TefResult
    {
        if (! $tx->provider_reference) {
            return new TefResult(status: 'pending', message: 'Pedido ainda sem número no Mercado Pago.');
        }
        $json = $this->call(fn () => $this->request($config)->get(self::BASE.'/v1/orders/'.$tx->provider_reference));

        return $this->read($json, $tx->method);
    }

    public function cancel(array $config, object $tx): TefResult
    {
        if (! $tx->provider_reference) {
            throw new TefException($this->label.': pedido sem número, nada a cancelar.');
        }
        $this->call(fn () => $this->request($config)
            ->withHeaders(['x-allow-cancelable-status' => 'at_terminal'])
            ->post(self::BASE.'/v1/orders/'.$tx->provider_reference.'/cancel'));

        return new TefResult(status: 'cancelled', reference: $tx->provider_reference, message: 'Cobrança cancelada na maquininha.');
    }

    public function undo(array $config, object $tx): TefResult
    {
        return $this->cancel($config, $tx);
    }

    public function refund(array $config, object $tx, float $amount): TefResult
    {
        if (! $tx->provider_reference) {
            throw new TefException($this->label.': pedido sem número, nada a estornar.');
        }
        $full = abs($amount - (float) $tx->amount) < 0.01;
        $body = $full ? [] : ['transactions' => ['payments' => [['amount' => number_format($amount, 2, '.', '')]]]];
        $json = $this->call(fn () => $this->request($config)
            ->withHeaders(['X-Idempotency-Key' => 'ref-'.$tx->id])
            ->post(self::BASE.'/v1/orders/'.$tx->provider_reference.'/refund', $body));

        return new TefResult(
            status: 'approved',
            reference: (string) ($json['id'] ?? $tx->provider_reference),
            message: $full ? 'Estorno total feito no Mercado Pago.' : 'Estorno de R$ '.number_format($amount, 2, ',', '.').' feito no Mercado Pago.',
            payload: $json,
        );
    }

    public function test(array $config): array
    {
        $this->need($config, ['access_token' => 'o access token']);
        $json = $this->call(fn () => $this->request($config)->get(self::BASE.'/terminals/v1/list'));
        $terminals = $this->terminalList($json);
        $wanted = $this->terminalId($config, false);
        if ($wanted && $terminals && ! in_array($wanted, $terminals, true)) {
            throw new TefException($this->label.': a conta respondeu, mas o terminal "'.$wanted.'" não está nela. Aparelhos encontrados: '.implode(', ', $terminals).'.');
        }

        return [
            'ok' => true,
            'message' => $terminals
                ? 'Conta em ordem. Aparelhos: '.implode(', ', $terminals).'.'
                : 'Conta em ordem, mas nenhuma maquininha Point apareceu nela.',
            'terminals' => $terminals,
        ];
    }

    private function request(array $config)
    {
        $token = (string) ($config['access_token'] ?? '');
        if ($token === '') {
            throw new TefException($this->label.': preencha o access token no cadastro da maquininha.');
        }

        return $this->http()->withToken($token)->asJson();
    }

    private function terminalId(array $config, bool $required = true): string
    {
        $id = trim((string) ($config['external_id'] ?? $config['terminal_id'] ?? ''));
        if ($id === '' && $required) {
            throw new TefException($this->label.': preencha o Terminal ID da maquininha no cadastro.');
        }

        return $id;
    }

    /** A lista de aparelhos vem aninhada; aceita os formatos conhecidos. */
    private function terminalList(array $json): array
    {
        $rows = $json['data']['terminals'] ?? $json['terminals'] ?? $json['data'] ?? [];
        $out = [];
        foreach (is_array($rows) ? $rows : [] as $row) {
            if (is_array($row) && ! empty($row['id'])) {
                $out[] = (string) $row['id'];
            }
        }

        return $out;
    }

    /** Traduz o pedido da Orders API para o nosso resultado. */
    private function read(array $json, ?string $method, ?string $pendingMessage = null): TefResult
    {
        $raw = (string) ($json['status'] ?? '');
        $status = self::STATUS_MAP[$raw] ?? 'pending';
        $payment = $json['transactions']['payments'][0] ?? [];
        $card = $payment['payment_method']['card'] ?? $payment['card'] ?? [];
        $detail = (string) ($payment['status_detail'] ?? $json['status_detail'] ?? '');

        $message = match ($status) {
            'approved' => 'Aprovado na maquininha.',
            'declined' => 'Recusado na maquininha'.($detail ? ' ('.$detail.')' : '').'.',
            'expired' => 'O cliente não passou o cartão no tempo da maquininha.',
            'cancelled' => 'Cobrança cancelada.',
            default => $pendingMessage ?? 'Aguardando o cartão na maquininha.',
        };

        $type = (string) ($payment['payment_method']['type'] ?? '');

        return new TefResult(
            status: $status,
            reference: isset($json['id']) ? (string) $json['id'] : null,
            nsu: $this->first($payment, ['transaction_id', 'id']),
            hostNsu: $this->first($payment, ['reference_id', 'external_reference']),
            authorizationCode: $this->first($payment, ['authorization_code', 'auth_code']),
            brand: $this->first($card, ['brand', 'card_brand']) ?: $this->first($payment, ['payment_method_id']),
            cardLast4: $this->first($card, ['last_four_digits', 'last4']),
            acquirer: 'Mercado Pago',
            terminalSerial: $this->first($json['config']['point'] ?? [], ['terminal_id']),
            method: $type === 'debit_card' ? 'debit' : ($type === 'credit_card' ? 'credit' : $method),
            installments: isset($payment['installments']) ? max(1, (int) $payment['installments']) : null,
            message: $message,
            payload: $json,
        );
    }

    private function first(array $row, array $keys): ?string
    {
        foreach ($keys as $k) {
            if (isset($row[$k]) && $row[$k] !== '' && ! is_array($row[$k])) {
                return (string) $row[$k];
            }
        }

        return null;
    }
}
