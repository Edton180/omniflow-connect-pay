<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef\Drivers;

use App\Services\Tef\TefException;
use App\Services\Tef\TefRequest;
use App\Services\Tef\TefResult;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/**
 * Base dos provedores de TEF. Regra de ouro: o driver nunca decide sozinho que a
 * venda foi paga. Quem grava é o TefManager, a partir do status devolvido aqui.
 */
abstract class TefDriver
{
    /** Nome mostrado na tela. */
    public string $label = 'TEF';

    /** Formas que a maquininha captura: credit, debit, pix, voucher. */
    public array $methods = ['credit', 'debit'];

    /** O que o provedor sabe fazer: cancel, refund, undo, reprint, admin, installments. */
    public array $capabilities = [];

    /** Precisa de um agente instalado no computador do caixa? */
    public bool $needsAgent = false;

    /** Já está pronto para uso? (os que dependem do agente local entram depois) */
    public bool $available = true;

    /** Campos de credencial que a tela pede. */
    public array $fields = [];

    /** Inicia a cobrança. O status pode voltar pending: o PDV consulta depois. */
    abstract public function start(array $config, TefRequest $req): TefResult;

    /** Consulta a transação. */
    abstract public function status(array $config, object $tx): TefResult;

    /** Confere a comunicação e as credenciais. */
    abstract public function test(array $config): array;

    /** Cancela a transação do dia (a adquirente desfaz antes da liquidação). */
    public function cancel(array $config, object $tx): TefResult
    {
        throw new TefException($this->label.' não aceita cancelamento pelo sistema. Cancele no portal da adquirente.');
    }

    /** Estorna total ou parcialmente uma transação já liquidada. */
    public function refund(array $config, object $tx, float $amount): TefResult
    {
        throw new TefException($this->label.' não aceita estorno pelo sistema. Estorne no portal da adquirente.');
    }

    /**
     * Desfazimento: a transação ficou pendente e o PDV não confirmou.
     * Deve garantir que a adquirente não cobre o cliente.
     */
    public function undo(array $config, object $tx): TefResult
    {
        return $this->cancel($config, $tx);
    }

    /** Vias do comprovante, para reimpressão. */
    public function reprint(array $config, object $tx): array
    {
        return ['customer' => $tx->receipt_customer, 'merchant' => $tx->receipt_merchant];
    }

    /** Funções administrativas do pinpad/maquininha. */
    public function admin(array $config, string $operation): array
    {
        throw new TefException($this->label.' não tem funções administrativas pelo sistema.');
    }

    /**
     * Liquidação do dia na adquirente, para a conciliação.
     *
     * Recebe as transações que o sistema tem como aprovadas naquele dia e devolve,
     * por id, o que a adquirente diz: ['fee' => taxa, 'net' => líquido,
     * 'settlement_date' => data do crédito]. Um id ausente da resposta é uma
     * divergência: o sistema aprovou e a adquirente não confirmou.
     *
     * @param  list<object>  $transactions
     * @return array<string, array{fee?: float, net?: float, settlement_date?: string}>
     */
    public function settlement(array $config, string $date, array $transactions): array
    {
        throw new TefException($this->label.' não informa a liquidação pelo sistema. Confira no portal da adquirente.');
    }

    protected function http(int $timeout = 60): PendingRequest
    {
        return Http::timeout($timeout)->connectTimeout(10)->acceptJson();
    }

    protected function need(array $c, array $fields): void
    {
        $missing = array_filter($fields, fn ($label, $k) => empty($c[$k]), ARRAY_FILTER_USE_BOTH);
        if ($missing) {
            throw new TefException($this->label.': preencha '.implode(', ', $missing).' no cadastro da maquininha.');
        }
    }

    protected function call(callable $request): array
    {
        try {
            $res = $request();
        } catch (ConnectionException) {
            throw new TefException($this->label.': não foi possível falar com a maquininha. Veja se ela está ligada e na internet.');
        }
        if ($res->failed()) {
            $j = $res->json();
            $msg = is_array($j) ? ($j['message'] ?? $j['error'] ?? $j['mensagem'] ?? $j['detail'] ?? null) : null;
            throw new TefException($this->label.' ['.$res->status().']: '.mb_substr((string) (is_string($msg) ? $msg : $res->body()), 0, 300));
        }

        return $res->json() ?? [];
    }
}
