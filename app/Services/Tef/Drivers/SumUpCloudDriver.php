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
 * SumUp pela Cloud API: o sistema inicia a cobrança e o leitor Solo ou o
 * terminal Go do lojista pedem o cartão, sem distância entre caixa e leitor.
 *
 * Documentação: https://developer.sumup.com/terminal-payments/cloud-api/
 *
 * O que a API permite e o que não permite:
 * - O valor vai em centavos ("value": 1234 é R$ 12,34).
 * - No Brasil a forma (credit ou debit) é obrigatória e o parcelado vai até 12.
 * - Cancelar só funciona enquanto o leitor espera o cartão, e a resposta não
 *   confirma nada: quem confirma é a consulta seguinte.
 * - O resultado chega por webhook (return_url) e também pela consulta.
 */
final class SumUpCloudDriver extends TefDriver
{
    public string $label = 'SumUp';

    public array $methods = ['credit', 'debit', 'pix'];

    public array $capabilities = ['cancel', 'refund', 'undo', 'reprint', 'installments'];

    public const BASE = 'https://api.sumup.com';

    public array $fields = [
        ['key' => 'api_key', 'label' => 'Chave de API (secret key)', 'type' => 'password', 'secret' => true, 'required' => true,
            'help' => 'No painel da SumUp, em Developers > API keys.'],
        ['key' => 'merchant_code', 'label' => 'Código do comerciante', 'type' => 'text', 'secret' => false, 'required' => true,
            'help' => 'O merchant code da conta SumUp.'],
        ['key' => 'external_id', 'label' => 'Reader ID do leitor', 'type' => 'text', 'secret' => false, 'required' => true,
            'help' => 'O código do leitor pareado. O botão Testar lista os leitores da conta.'],
        ['key' => 'affiliate_key', 'label' => 'Affiliate key', 'type' => 'password', 'secret' => true, 'required' => false,
            'help' => 'Pedida pela SumUp em algumas contas. Deixe vazio se não tiver.'],
        ['key' => 'affiliate_app_id', 'label' => 'Affiliate app id', 'type' => 'text', 'secret' => false, 'required' => false],
        ['key' => 'terminal_go', 'label' => 'É um terminal Go (não um leitor Solo)', 'type' => 'bool', 'secret' => false, 'default' => false,
            'help' => 'O Go usa outro endereço na API da SumUp.'],
    ];

    public function start(array $config, TefRequest $req): TefResult
    {
        $reader = $this->readerId($config);
        $body = array_filter([
            'total_amount' => [
                'currency' => (string) ($config['moeda'] ?? 'BRL'),
                'value' => (int) round($req->amount * 100),
                'minor_unit' => 2,
            ],
            'card_type' => $req->method === 'pix' ? null : ($req->method === 'debit' ? 'debit' : 'credit'),
            'payment_type' => $req->method === 'pix' ? 'pix' : 'card',
            'installments' => $req->installments > 1 ? min(12, $req->installments) : null,
            'description' => mb_substr($req->description ?: 'Venda no PDV', 0, 120),
            'return_url' => $config['callback_url'] ?? null,
            'affiliate' => $this->affiliate($config, $req),
        ], fn ($v) => $v !== null);

        $path = ! empty($config['terminal_go'])
            ? '/v0/merchants/'.$this->merchant($config).'/readers/'.$reader.'/go-checkout'
            : '/v0.1/merchants/'.$this->merchant($config).'/readers/'.$reader.'/checkout';

        $json = $this->call(fn () => $this->request($config)->post(self::BASE.$path, $body));
        $ref = (string) ($json['data']['client_transaction_id'] ?? $json['data']['checkout_id'] ?? $json['client_transaction_id'] ?? '');
        if ($ref === '') {
            throw new TefException($this->label.': a cobrança foi aceita mas a SumUp não devolveu o número da transação. Confira no painel antes de repetir.');
        }

        return new TefResult(
            status: 'pending',
            reference: $ref,
            method: $req->method,
            installments: $req->installments,
            message: 'Siga no leitor SumUp.',
            payload: $json['data'] ?? $json,
        );
    }

    public function status(array $config, object $tx): TefResult
    {
        if (! $tx->provider_reference) {
            return new TefResult(status: 'pending', message: 'Cobrança ainda sem número na SumUp.');
        }
        // A transação é consultada pela referência do integrador (client_transaction_id).
        $json = $this->call(fn () => $this->request($config)->get(
            self::BASE.'/v2.1/merchants/'.$this->merchant($config).'/transactions',
            ['client_transaction_id' => $tx->provider_reference],
        ));

        return $this->read($json, $tx);
    }

    public function cancel(array $config, object $tx): TefResult
    {
        $this->call(fn () => $this->request($config)->post(
            self::BASE.'/v0.1/merchants/'.$this->merchant($config).'/readers/'.$this->readerId($config).'/terminate'
        ));

        // A SumUp não confirma o cancelamento na resposta: o status real vem na consulta.
        return new TefResult(status: 'cancelled', reference: $tx->provider_reference, message: 'Pedido de cancelamento enviado ao leitor.');
    }

    public function undo(array $config, object $tx): TefResult
    {
        return $this->cancel($config, $tx);
    }

    public function refund(array $config, object $tx, float $amount): TefResult
    {
        $id = $this->transactionId($config, $tx);
        $full = abs($amount - (float) $tx->amount) < 0.01;
        $this->call(fn () => $this->request($config)->post(
            self::BASE.'/v1.0/merchants/'.$this->merchant($config).'/payments/'.$id.'/refunds',
            $full ? [] : ['amount' => (int) round($amount * 100)],
        ));

        return new TefResult(
            status: 'approved',
            reference: $id,
            message: $full ? 'Estorno total feito na SumUp.' : 'Estorno de R$ '.number_format($amount, 2, ',', '.').' feito na SumUp.',
        );
    }

    public function test(array $config): array
    {
        $this->need($config, ['api_key' => 'a chave de API', 'merchant_code' => 'o código do comerciante']);
        $json = $this->call(fn () => $this->request($config)->get(self::BASE.'/v0.1/merchants/'.$this->merchant($config).'/readers'));
        $items = $json['items'] ?? $json['data'] ?? $json;
        $ids = [];
        foreach (is_array($items) ? $items : [] as $row) {
            if (is_array($row) && ! empty($row['id'])) {
                $ids[] = (string) $row['id'].(isset($row['name']) ? ' ('.$row['name'].')' : '');
            }
        }
        $wanted = trim((string) ($config['external_id'] ?? ''));
        if ($wanted && $ids && ! array_filter($ids, fn ($i) => str_starts_with($i, $wanted))) {
            throw new TefException($this->label.': a conta respondeu, mas o leitor "'.$wanted.'" não está nela. Leitores encontrados: '.implode(', ', $ids).'.');
        }

        return [
            'ok' => true,
            'message' => $ids ? 'Conta em ordem. Leitores: '.implode(', ', $ids).'.' : 'Conta em ordem, mas nenhum leitor pareado apareceu nela.',
            'terminals' => $ids,
        ];
    }

    private function request(array $config)
    {
        $key = (string) ($config['api_key'] ?? $config['access_token'] ?? '');
        if ($key === '') {
            throw new TefException($this->label.': preencha a chave de API no cadastro da maquininha.');
        }

        return $this->http()->withToken($key)->asJson();
    }

    private function merchant(array $config): string
    {
        $code = trim((string) ($config['merchant_code'] ?? ''));
        if ($code === '') {
            throw new TefException($this->label.': preencha o código do comerciante no cadastro da maquininha.');
        }

        return rawurlencode($code);
    }

    private function readerId(array $config): string
    {
        $id = trim((string) ($config['external_id'] ?? $config['reader_id'] ?? ''));
        if ($id === '') {
            throw new TefException($this->label.': preencha o Reader ID do leitor no cadastro da maquininha.');
        }

        return rawurlencode($id);
    }

    private function affiliate(array $config, TefRequest $req): ?array
    {
        if (empty($config['affiliate_key'])) {
            return null;
        }

        return array_filter([
            'key' => (string) $config['affiliate_key'],
            'app_id' => (string) ($config['affiliate_app_id'] ?? 'omniflow-pdv'),
            'foreign_transaction_id' => mb_substr($req->idempotencyKey, 0, 64),
        ]);
    }

    /** O id da transação na SumUp, necessário para o estorno. */
    private function transactionId(array $config, object $tx): string
    {
        $payload = is_string($tx->provider_payload ?? null) ? (json_decode($tx->provider_payload, true) ?: []) : (array) ($tx->provider_payload ?? []);
        $id = (string) ($payload['transaction_id'] ?? $payload['id'] ?? '');
        if ($id !== '') {
            return $id;
        }
        $found = $this->read($this->call(fn () => $this->request($config)->get(
            self::BASE.'/v2.1/merchants/'.$this->merchant($config).'/transactions',
            ['client_transaction_id' => $tx->provider_reference],
        )), $tx);
        $id = (string) ($found->payload['transaction_id'] ?? $found->payload['id'] ?? '');
        if ($id === '') {
            throw new TefException($this->label.': não foi possível achar essa transação na SumUp para estornar. Estorne pelo painel da SumUp.');
        }

        return $id;
    }

    private function read(array $json, object $tx): TefResult
    {
        $row = $json['items'][0] ?? $json['data'] ?? $json;
        $raw = mb_strtolower((string) ($row['status'] ?? ''));
        $status = match ($raw) {
            'successful', 'paid' => 'approved',
            'failed', 'cancelled', 'canceled' => $raw === 'failed' ? 'declined' : 'cancelled',
            'refunded' => 'cancelled',
            default => 'pending',
        };
        $card = $row['card'] ?? [];
        $reason = (string) ($row['failure_reason'] ?? $row['status_detail'] ?? '');

        return new TefResult(
            status: $status,
            reference: (string) ($row['client_transaction_id'] ?? $tx->provider_reference ?? ''),
            nsu: isset($row['transaction_code']) ? (string) $row['transaction_code'] : (isset($row['id']) ? (string) $row['id'] : null),
            authorizationCode: isset($row['auth_code']) ? (string) $row['auth_code'] : null,
            brand: isset($card['type']) ? (string) $card['type'] : null,
            cardLast4: isset($card['last_4_digits']) ? (string) $card['last_4_digits'] : null,
            acquirer: 'SumUp',
            method: isset($row['card_type']) ? ((string) $row['card_type'] === 'debit' ? 'debit' : 'credit') : $tx->method,
            installments: isset($row['installments_count']) ? max(1, (int) $row['installments_count']) : null,
            message: match ($status) {
                'approved' => 'Aprovado no leitor SumUp.',
                'declined' => 'Recusado no leitor'.($reason ? ' ('.$reason.')' : '').'.',
                'cancelled' => 'Cobrança cancelada.',
                default => 'Aguardando o cartão no leitor.',
            },
            payload: is_array($row) ? $row : [],
        );
    }
}
