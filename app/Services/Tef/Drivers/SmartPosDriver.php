<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef\Drivers;

use App\Services\Tef\Brands;
use App\Services\Tef\TefException;
use App\Services\Tef\TefRequest;
use App\Services\Tef\TefResult;

/**
 * PDV na própria maquininha (smart POS): o PDV abre na tela do aparelho Android
 * e chama o aplicativo de pagamento da marca por deeplink. O resultado volta
 * para o endereço de retorno, que fecha a transação.
 *
 * A Stone (e a Ton, mesma plataforma) publica o deeplink e já vem pronto:
 * payment-app://pay para pagar e cancel-app://cancel para cancelar
 * (https://sdkandroid.stone.com.br/reference/explicacao-deeplink).
 *
 * As outras marcas não publicam o deeplink abertamente. Para elas o cadastro tem
 * os campos do deeplink (esquema, caminho e nome de cada parâmetro): quem tem o
 * manual da adquirente preenche uma vez e a maquininha passa a funcionar sem
 * precisar mexer no sistema. Enquanto não estiver preenchido, o sistema avisa em
 * vez de fingir que cobrou.
 */
final class SmartPosDriver extends TefDriver
{
    public string $label = 'maquininha (PDV no aparelho)';

    public array $methods = ['credit', 'debit', 'pix', 'voucher'];

    public array $capabilities = ['cancel', 'undo', 'reprint', 'installments', 'deeplink'];

    /**
     * Receitas de deeplink conhecidas.
     *
     * valor_em: centavos ou reais. params: nome do parâmetro de cada dado.
     * retorno: de onde ler cada campo na volta. sucesso: como saber que aprovou.
     */
    public const PRESETS = [
        'stone' => [
            'name' => 'Stone e Ton (documentado pela Stone)',
            'pagar' => 'payment-app://pay',
            'cancelar' => 'cancel-app://cancel',
            'valor_em' => 'centavos',
            'params' => [
                'amount' => 'amount',
                'method' => 'transaction_type',
                'installment_count' => 'installment_count',
                'installment_type' => 'installment_type',
                'order_id' => 'order_id',
                'return_scheme' => 'return_scheme',
                'editable_amount' => 'editable_amount',
            ],
            'methods' => ['credit' => 'CREDIT', 'debit' => 'DEBIT', 'pix' => 'PIX', 'voucher' => 'VOUCHER'],
            'sucesso' => ['campo' => 'code', 'igual' => '0'],
            'retorno' => [
                'nsu' => 'atk', 'host_nsu' => 'itk', 'authorization_code' => 'authorization_code',
                'brand' => 'brand', 'pan' => 'pan', 'installments' => 'installment_count',
                'message' => 'message', 'type' => 'type',
            ],
            'cancelar_params' => ['atk' => 'atk', 'amount' => 'amount', 'return_scheme' => 'returnscheme'],
        ],
        'manual' => [
            'name' => 'Outra marca (preencher com o manual da adquirente)',
            'pagar' => '',
            'cancelar' => '',
            'valor_em' => 'centavos',
            'params' => ['amount' => 'amount', 'method' => 'payment_type', 'installment_count' => 'installments', 'order_id' => 'order_id', 'return_scheme' => 'return_url'],
            'methods' => ['credit' => 'CREDIT', 'debit' => 'DEBIT', 'pix' => 'PIX', 'voucher' => 'VOUCHER'],
            'sucesso' => ['campo' => 'code', 'igual' => '0'],
            'retorno' => ['nsu' => 'nsu', 'authorization_code' => 'authorization_code', 'brand' => 'brand', 'pan' => 'pan', 'message' => 'message'],
            'cancelar_params' => ['atk' => 'nsu', 'amount' => 'amount', 'return_scheme' => 'return_url'],
        ],
    ];

    public array $fields = [
        ['key' => 'deeplink_receita', 'label' => 'Receita do deeplink', 'type' => 'select', 'secret' => false,
            'options' => ['stone' => 'Stone e Ton (já pronta)', 'manual' => 'Outra marca (preencher abaixo)'],
            'help' => 'A Stone publica o deeplink e já vem configurado. Para as outras, pegue o endereço no manual da adquirente.'],
        ['key' => 'deeplink_pagar', 'label' => 'Endereço do deeplink de pagamento', 'type' => 'text', 'secret' => false,
            'help' => 'Por exemplo payment-app://pay. Deixe vazio para usar o da receita escolhida.'],
        ['key' => 'deeplink_cancelar', 'label' => 'Endereço do deeplink de cancelamento', 'type' => 'text', 'secret' => false],
        ['key' => 'deeplink_valor_em', 'label' => 'O valor vai em', 'type' => 'select', 'secret' => false,
            'options' => ['centavos' => 'Centavos (12345 = R$ 123,45)', 'reais' => 'Reais (123.45)']],
        ['key' => 'deeplink_params', 'label' => 'Nome dos parâmetros', 'type' => 'map', 'secret' => false,
            'help' => 'Só mexa se o manual da adquirente usar outros nomes. Chaves: amount, method, installment_count, order_id, return_scheme.'],
        ['key' => 'deeplink_retorno', 'label' => 'Nome dos campos na volta', 'type' => 'map', 'secret' => false,
            'help' => 'Chaves: nsu, authorization_code, brand, pan, installments, message.'],
        ['key' => 'deeplink_extra', 'label' => 'Parâmetros fixos', 'type' => 'map', 'secret' => false,
            'help' => 'Pares que vão em toda cobrança, se a adquirente pedir.'],
    ];

    public function start(array $config, TefRequest $req): TefResult
    {
        $recipe = $this->recipe($config);
        $base = trim((string) ($config['deeplink_pagar'] ?? '')) ?: $recipe['pagar'];
        if ($base === '') {
            throw new TefException(
                Brands::name((string) ($config['brand'] ?? '')).': falta o endereço do deeplink desta maquininha. '
                .'Peça o manual de integração à adquirente e preencha o endereço no cadastro da maquininha. Ver docs/pdv/tef.md.'
            );
        }
        $p = $recipe['params'];
        $query = array_filter([
            $p['amount'] => $this->amount($config, $recipe, $req->amount),
            $p['method'] => $recipe['methods'][$req->method] ?? mb_strtoupper($req->method),
            $p['order_id'] => $req->serviceOrderId ? mb_substr($req->serviceOrderId, 0, 32) : $req->idempotencyKey,
            $p['return_scheme'] => (string) ($config['callback_url'] ?? $config['return_scheme'] ?? ''),
        ], fn ($v) => $v !== null && $v !== '');
        if ($req->installments > 1) {
            $query[$p['installment_count']] = (string) $req->installments;
            if (! empty($p['installment_type'])) {
                $query[$p['installment_type']] = (string) ($config['parcelamento_de'] ?? 'MERCHANT');
            }
        }
        foreach ($this->map($config, 'deeplink_extra') as $k => $v) {
            $query[$k] = (string) $v;
        }

        return new TefResult(
            status: 'pending',
            reference: $req->idempotencyKey,
            method: $req->method,
            installments: $req->installments,
            message: 'Siga na maquininha. O resultado volta sozinho para o PDV.',
            payload: ['deeplink' => $base.(str_contains($base, '?') ? '&' : '?').http_build_query($query), 'aguarda_retorno' => true],
        );
    }

    public function status(array $config, object $tx): TefResult
    {
        // Não há como consultar: quem traz o resultado é o retorno do aplicativo.
        return new TefResult(
            status: 'pending',
            reference: $tx->provider_reference,
            message: 'Aguardando o aplicativo da maquininha devolver o resultado.',
        );
    }

    /**
     * Lê a volta do aplicativo de pagamento e transforma em resultado.
     *
     * @param  array<string, mixed>  $data  o que veio na URL de retorno
     */
    public function callback(array $config, object $tx, array $data): TefResult
    {
        $recipe = $this->recipe($config);
        $r = $recipe['retorno'] + ['nsu' => 'nsu', 'message' => 'message'];
        $ok = $recipe['sucesso'];
        $value = (string) ($data[$ok['campo']] ?? '');
        $explicit = isset($data['success']) ? filter_var($data['success'], FILTER_VALIDATE_BOOLEAN) : null;
        $approved = $explicit ?? ($value !== '' && $value === (string) $ok['igual']);
        $message = (string) ($data[$r['message']] ?? $data['reason'] ?? '');
        $pan = (string) ($data[$r['pan'] ?? 'pan'] ?? '');
        $last4 = preg_match('/(\d{4})\D*$/', $pan, $m) ? $m[1] : null;
        $type = mb_strtolower((string) ($data[$r['type'] ?? 'type'] ?? ''));

        return new TefResult(
            status: $approved ? 'approved' : ($value === '' && $explicit === null ? 'error' : 'declined'),
            reference: $tx->provider_reference,
            nsu: ($data[$r['nsu']] ?? null) !== null ? (string) $data[$r['nsu']] : null,
            hostNsu: isset($r['host_nsu'], $data[$r['host_nsu']]) ? (string) $data[$r['host_nsu']] : null,
            authorizationCode: isset($r['authorization_code'], $data[$r['authorization_code']]) ? (string) $data[$r['authorization_code']] : null,
            brand: isset($r['brand'], $data[$r['brand']]) ? (string) $data[$r['brand']] : null,
            cardLast4: $last4,
            acquirer: Brands::name((string) ($config['brand'] ?? '')),
            method: str_contains($type, 'déb') || str_contains($type, 'deb') ? 'debit' : ($type !== '' ? 'credit' : $tx->method),
            installments: isset($r['installments'], $data[$r['installments']]) ? max(1, (int) $data[$r['installments']]) : null,
            message: $approved
                ? 'Aprovado na maquininha.'
                : ($message !== '' ? 'Recusado na maquininha: '.mb_substr($message, 0, 200) : 'A maquininha não aprovou a cobrança.'),
            payload: $data,
        );
    }

    /** Monta o deeplink de cancelamento, que o PDV abre na própria maquininha. */
    public function cancel(array $config, object $tx): TefResult
    {
        $recipe = $this->recipe($config);
        $base = trim((string) ($config['deeplink_cancelar'] ?? '')) ?: $recipe['cancelar'];
        if ($base === '') {
            throw new TefException(Brands::name((string) ($config['brand'] ?? '')).': esta maquininha não tem deeplink de cancelamento configurado. Cancele na própria maquininha, pelo menu de cancelamento de venda.');
        }
        $c = $recipe['cancelar_params'];
        $query = array_filter([
            $c['atk'] => (string) ($tx->nsu ?? ''),
            $c['amount'] => $this->amount($config, $recipe, (float) $tx->amount),
            $c['return_scheme'] => (string) ($config['callback_url'] ?? $config['return_scheme'] ?? ''),
        ], fn ($v) => $v !== null && $v !== '');

        return new TefResult(
            status: 'pending',
            reference: $tx->provider_reference,
            message: 'Confirme o cancelamento na maquininha.',
            payload: ['deeplink' => $base.'?'.http_build_query($query), 'aguarda_retorno' => true],
        );
    }

    public function refund(array $config, object $tx, float $amount): TefResult
    {
        throw new TefException(
            Brands::name((string) ($config['brand'] ?? '')).': o estorno de venda de dia anterior é feito na própria maquininha, '
            .'pelo menu de cancelamento, ou no portal da adquirente. A devolução fica registrada aqui de qualquer forma.'
        );
    }

    public function test(array $config): array
    {
        $recipe = $this->recipe($config);
        $base = trim((string) ($config['deeplink_pagar'] ?? '')) ?: $recipe['pagar'];
        if ($base === '') {
            throw new TefException('Falta o endereço do deeplink. Pegue no manual de integração da adquirente e preencha no cadastro.');
        }

        return [
            'ok' => true,
            'message' => 'Deeplink configurado: '.$base.'. O teste de verdade é uma venda de R$ 1,00 na própria maquininha, '
                .'porque só o aparelho sabe responder.',
            'deeplink' => $base,
        ];
    }

    private function recipe(array $config): array
    {
        $key = (string) ($config['deeplink_receita'] ?? '');
        if ($key === '') {
            $key = in_array((string) ($config['brand'] ?? ''), ['stone', 'ton'], true) ? 'stone' : 'manual';
        }
        $recipe = self::PRESETS[$key] ?? self::PRESETS['manual'];
        $recipe['params'] = $this->map($config, 'deeplink_params') + $recipe['params'];
        $recipe['retorno'] = $this->map($config, 'deeplink_retorno') + $recipe['retorno'];
        if (! empty($config['deeplink_valor_em'])) {
            $recipe['valor_em'] = (string) $config['deeplink_valor_em'];
        }

        return $recipe;
    }

    private function map(array $config, string $key): array
    {
        $raw = $config[$key] ?? [];
        if (is_string($raw)) {
            $raw = json_decode($raw, true) ?: [];
        }

        return is_array($raw) ? array_filter($raw, fn ($v) => is_scalar($v) && (string) $v !== '') : [];
    }

    private function amount(array $config, array $recipe, float $amount): string
    {
        return ($recipe['valor_em'] ?? 'centavos') === 'reais'
            ? number_format($amount, 2, '.', '')
            : (string) (int) round($amount * 100);
    }
}
