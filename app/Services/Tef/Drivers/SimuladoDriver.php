<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef\Drivers;

use App\Services\Tef\TefException;
use App\Services\Tef\TefRequest;
use App\Services\Tef\TefResult;
use Illuminate\Support\Carbon;

/**
 * Maquininha simulada: faz o PDV inteiro funcionar sem hardware nenhum, para
 * demonstração, treinamento e teste de cada caminho do fluxo.
 *
 * Nada de dinheiro se move. O NSU começa com SIM, a venda fica marcada como
 * simulada no banco e o comprovante traz o aviso em destaque.
 *
 * Ajustes em settings: resultado (aprovar, recusar, cliente_cancelou,
 * sem_comunicacao, expirar), demora_segundos e bandeira.
 */
final class SimuladoDriver extends TefDriver
{
    public string $label = 'Maquininha simulada';

    public array $methods = ['credit', 'debit', 'pix', 'voucher'];

    public array $capabilities = ['cancel', 'refund', 'undo', 'reprint', 'admin', 'installments'];

    public const AVISO = '*** SIMULADO - NAO MOVIMENTA DINHEIRO ***';

    public const RESULTS = ['aprovar', 'recusar', 'cliente_cancelou', 'sem_comunicacao', 'expirar'];

    public function start(array $config, TefRequest $req): TefResult
    {
        if (($config['resultado'] ?? 'aprovar') === 'sem_comunicacao') {
            throw new TefException('Maquininha simulada: sem comunicação (resultado escolhido no cadastro).');
        }
        $delay = max(0, (int) ($config['demora_segundos'] ?? 0));
        $reference = 'SIM-'.strtoupper(substr(bin2hex(random_bytes(6)), 0, 12));
        if ($delay > 0) {
            return new TefResult(
                status: 'pending',
                reference: $reference,
                method: $req->method,
                installments: $req->installments,
                message: 'Siga na maquininha simulada.',
                payload: ['simulado' => true, 'demora_segundos' => $delay, 'resultado' => $config['resultado'] ?? 'aprovar'],
            );
        }

        return $this->decide($config, $reference, $req->method, $req->installments, $req->amount, $req->kind);
    }

    public function status(array $config, object $tx): TefResult
    {
        $payload = is_string($tx->provider_payload ?? null) ? (json_decode($tx->provider_payload, true) ?: []) : (array) ($tx->provider_payload ?? []);
        $delay = max(0, (int) ($payload['demora_segundos'] ?? 0));
        $started = Carbon::parse($tx->started_at ?? $tx->created_at);
        if ($started->copy()->addSeconds($delay)->isFuture()) {
            return new TefResult(status: 'pending', reference: $tx->provider_reference, message: 'Siga na maquininha simulada.');
        }

        return $this->decide(
            ['resultado' => $payload['resultado'] ?? ($config['resultado'] ?? 'aprovar')] + $config,
            (string) $tx->provider_reference,
            (string) $tx->method,
            (int) $tx->installments,
            (float) $tx->amount,
            (string) $tx->kind,
        );
    }

    public function cancel(array $config, object $tx): TefResult
    {
        return new TefResult(
            status: 'cancelled',
            reference: $tx->provider_reference,
            nsu: $tx->nsu,
            message: 'Cancelamento simulado.',
            receiptCustomer: $this->receipt($tx->nsu ?: 'SIM', (float) $tx->amount, 'CANCELAMENTO', (string) $tx->method, 1, $this->brand($config)),
            payload: ['simulado' => true, 'kind' => 'cancel'],
        );
    }

    public function refund(array $config, object $tx, float $amount): TefResult
    {
        return new TefResult(
            status: 'approved',
            reference: 'SIM-EST-'.strtoupper(substr(bin2hex(random_bytes(5)), 0, 10)),
            nsu: 'SIM'.random_int(100000, 999999),
            authorizationCode: (string) random_int(100000, 999999),
            brand: $this->brand($config),
            method: (string) $tx->method,
            message: 'Estorno simulado de '.number_format($amount, 2, ',', '.').'.',
            receiptCustomer: $this->receipt('SIM', $amount, 'ESTORNO', (string) $tx->method, 1, $this->brand($config)),
            payload: ['simulado' => true, 'kind' => 'refund', 'amount' => $amount],
        );
    }

    public function undo(array $config, object $tx): TefResult
    {
        return new TefResult(
            status: 'undone',
            reference: $tx->provider_reference,
            message: 'Desfazimento simulado: a transação não foi cobrada.',
            payload: ['simulado' => true, 'kind' => 'undo'],
        );
    }

    public function admin(array $config, string $operation): array
    {
        return ['operation' => $operation, 'receipt' => self::AVISO."\nFUNCAO ADMINISTRATIVA SIMULADA: ".$operation];
    }

    /**
     * Liquidação simulada: taxa de 2,5% no crédito, 1,5% no débito e 0,99% no Pix,
     * com crédito em D+1 no débito e no Pix e D+30 no crédito. Serve para a tela de
     * conciliação ter dados coerentes sem adquirente nenhuma.
     */
    public function settlement(array $config, string $date, array $transactions): array
    {
        $rates = ['credit' => 0.025, 'debit' => 0.015, 'pix' => 0.0099, 'voucher' => 0.02];
        $out = [];
        foreach ($transactions as $tx) {
            $rate = $rates[(string) $tx->method] ?? 0.02;
            $gross = (float) $tx->amount;
            $fee = round($gross * $rate, 2);
            $days = (string) $tx->method === 'credit' ? 30 : 1;
            $out[(string) $tx->id] = [
                'fee' => $fee,
                'net' => round($gross - $fee, 2),
                'settlement_date' => Carbon::parse($date)->addDays($days)->toDateString(),
            ];
        }

        return $out;
    }

    public function test(array $config): array
    {
        $resultado = (string) ($config['resultado'] ?? 'aprovar');
        if (! in_array($resultado, self::RESULTS, true)) {
            throw new TefException('Resultado inválido. Use: '.implode(', ', self::RESULTS).'.');
        }

        return ['ok' => true, 'message' => 'Maquininha simulada pronta. Resultado configurado: '.$resultado.'.'];
    }

    private function decide(array $config, string $reference, string $method, int $installments, float $amount, string $kind): TefResult
    {
        $brand = $this->brand($config);
        $last4 = str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);

        return match ((string) ($config['resultado'] ?? 'aprovar')) {
            'recusar' => new TefResult(status: 'declined', reference: $reference, method: $method, brand: $brand, cardLast4: $last4, message: 'Recusado pelo emissor (simulado).', payload: ['simulado' => true]),
            'cliente_cancelou' => new TefResult(status: 'cancelled', reference: $reference, method: $method, message: 'O cliente cancelou na maquininha (simulado).', payload: ['simulado' => true]),
            'sem_comunicacao' => new TefResult(status: 'error', reference: $reference, method: $method, message: 'Sem comunicação com a maquininha (simulado).', payload: ['simulado' => true]),
            'expirar' => new TefResult(status: 'expired', reference: $reference, method: $method, message: 'A maquininha não respondeu no tempo (simulado).', payload: ['simulado' => true]),
            default => new TefResult(
                status: 'approved',
                reference: $reference,
                nsu: 'SIM'.random_int(100000, 999999),
                hostNsu: (string) random_int(100000000, 999999999),
                authorizationCode: (string) random_int(100000, 999999),
                brand: $brand,
                cardLast4: $last4,
                acquirer: 'Simulado',
                terminalSerial: 'SIM-0001',
                method: $method,
                installments: $installments,
                message: 'Aprovado (simulado).',
                receiptCustomer: $this->receipt('SIM', $amount, 'VENDA', $method, $installments, $brand),
                receiptMerchant: $this->receipt('SIM', $amount, 'VENDA - VIA DO ESTABELECIMENTO', $method, $installments, $brand),
                payload: ['simulado' => true, 'kind' => $kind],
            ),
        };
    }

    private function brand(array $config): string
    {
        return (string) ($config['bandeira'] ?? 'SIMULADA');
    }

    private function receipt(string $nsu, float $amount, string $title, string $method, int $installments, string $brand): string
    {
        $labels = ['credit' => 'CREDITO', 'debit' => 'DEBITO', 'pix' => 'PIX', 'voucher' => 'VOUCHER'];

        return implode("\n", [
            self::AVISO,
            $title,
            'FORMA: '.($labels[$method] ?? strtoupper($method)).($installments > 1 ? ' '.$installments.'X' : ''),
            'BANDEIRA: '.$brand,
            'VALOR: R$ '.number_format($amount, 2, ',', '.'),
            'NSU: '.$nsu,
            'DATA: '.now()->format('d/m/Y H:i'),
            self::AVISO,
        ]);
    }
}
