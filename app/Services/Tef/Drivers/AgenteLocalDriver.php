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
 * Pinpad com servidor TEF, pelo agente OmniFlow TEF instalado no computador do
 * caixa. É o caminho das marcas que não publicam API de cobrança remota: o
 * agente fala com o servidor TEF da adquirente (SiTef, PayGo, Stone TEF) e o
 * sistema fala com o agente.
 *
 * Dois modos de acesso, porque o agente mora na rede do lojista:
 *
 * - navegador (padrão): o sistema monta o pedido e o navegador do caixa chama o
 *   agente em 127.0.0.1, devolvendo o resultado ao sistema. Funciona com o
 *   sistema hospedado em qualquer lugar.
 * - servidor: o próprio sistema chama o agente pela rede. Só serve quando o
 *   sistema roda na rede da loja e o agente tem endereço alcançável.
 *
 * O protocolo do agente está em docs/pdv/tef.md, seção "Agente OmniFlow TEF".
 * O agente é um programa separado, de instalação no caixa.
 */
final class AgenteLocalDriver extends TefDriver
{
    public string $label = 'pinpad com servidor TEF';

    public array $methods = ['credit', 'debit', 'pix', 'voucher'];

    public array $capabilities = ['cancel', 'refund', 'undo', 'reprint', 'admin', 'installments', 'agente'];

    public bool $needsAgent = true;

    public const PORTA_PADRAO = 7890;

    /** Operações administrativas que o agente aceita. */
    public const ADMIN = ['reimpressao', 'relatorio', 'reabertura', 'teste_pinpad', 'instalacao'];

    public array $fields = [
        ['key' => 'acesso', 'label' => 'Quem fala com o agente', 'type' => 'select', 'secret' => false,
            'options' => ['navegador' => 'O navegador do caixa (recomendado)', 'servidor' => 'O próprio sistema, pela rede'],
            'help' => 'No modo navegador o sistema não precisa alcançar a rede da loja.'],
        ['key' => 'agente_url', 'label' => 'Endereço do agente', 'type' => 'text', 'secret' => false,
            'help' => 'Padrão http://127.0.0.1:'.self::PORTA_PADRAO.'. No modo servidor, use o IP do computador do caixa.'],
        ['key' => 'agente_token', 'label' => 'Senha do agente', 'type' => 'password', 'secret' => true, 'required' => true,
            'help' => 'A mesma senha configurada na instalação do agente no caixa.'],
        ['key' => 'servidor_tef', 'label' => 'Servidor TEF', 'type' => 'select', 'secret' => false,
            'options' => ['sitef' => 'SiTef (Software Express)', 'paygo' => 'PayGo (Setis/Elgin)', 'stone' => 'Stone TEF', 'outro' => 'Outro'],
            'help' => 'Qual servidor TEF o agente usa para falar com a adquirente.'],
        ['key' => 'empresa_tef', 'label' => 'Código da empresa no TEF', 'type' => 'text', 'secret' => false,
            'help' => 'O código que a adquirente ou a casa de TEF entregou no credenciamento.'],
        ['key' => 'terminal_tef', 'label' => 'Código do terminal no TEF', 'type' => 'text', 'secret' => false],
    ];

    public function start(array $config, TefRequest $req): TefResult
    {
        $body = array_filter([
            'referencia' => $req->idempotencyKey,
            'valor' => number_format($req->amount, 2, '.', ''),
            'forma' => $req->method,
            'parcelas' => $req->installments,
            'parcelamento' => $req->installments > 1 ? (string) ($config['parcelamento_de'] ?? 'loja') : null,
            'venda' => $req->serviceOrderId,
            'descricao' => $req->description,
            'empresa' => $config['empresa_tef'] ?? null,
            'terminal' => $config['terminal_tef'] ?? null,
            'servidor_tef' => $config['servidor_tef'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');

        if ($this->byBrowser($config)) {
            return new TefResult(
                status: 'pending',
                reference: $req->idempotencyKey,
                method: $req->method,
                installments: $req->installments,
                message: 'Siga no pinpad do caixa.',
                payload: ['agente' => $this->instruction($config, 'POST', '/venda', $body), 'aguarda_retorno' => true],
            );
        }

        return $this->fromAgent($config, $this->post($config, '/venda', $body), $req->method, $req->installments);
    }

    public function status(array $config, object $tx): TefResult
    {
        if ($this->byBrowser($config)) {
            return new TefResult(
                status: 'pending',
                reference: $tx->provider_reference,
                message: 'Aguardando o pinpad do caixa.',
                payload: ['agente' => $this->instruction($config, 'GET', '/transacao/'.rawurlencode((string) $tx->provider_reference))],
            );
        }

        return $this->fromAgent($config, $this->get($config, '/transacao/'.rawurlencode((string) $tx->provider_reference)), $tx->method);
    }

    /** Resultado que o navegador do caixa trouxe do agente. */
    public function callback(array $config, object $tx, array $data): TefResult
    {
        return $this->fromAgent($config, $data, $tx->method, (int) $tx->installments);
    }

    public function cancel(array $config, object $tx): TefResult
    {
        return $this->operation($config, $tx, 'cancelar', 'Cancelamento pedido ao pinpad.');
    }

    public function undo(array $config, object $tx): TefResult
    {
        return $this->operation($config, $tx, 'desfazer', 'Desfazimento pedido ao pinpad.');
    }

    public function refund(array $config, object $tx, float $amount): TefResult
    {
        $body = ['valor' => number_format($amount, 2, '.', '')];
        if ($this->byBrowser($config)) {
            return new TefResult(
                status: 'pending',
                reference: $tx->provider_reference,
                message: 'Confirme o estorno no pinpad.',
                payload: ['agente' => $this->instruction($config, 'POST', '/transacao/'.rawurlencode((string) $tx->provider_reference).'/estornar', $body), 'aguarda_retorno' => true],
            );
        }

        return $this->fromAgent($config, $this->post($config, '/transacao/'.rawurlencode((string) $tx->provider_reference).'/estornar', $body), $tx->method);
    }

    public function admin(array $config, string $operation): array
    {
        if (! in_array($operation, self::ADMIN, true)) {
            throw new TefException('Operação administrativa desconhecida: '.$operation.'.');
        }
        if ($this->byBrowser($config)) {
            return ['pending' => true, 'agente' => $this->instruction($config, 'POST', '/administrativo', ['operacao' => $operation])];
        }

        return $this->post($config, '/administrativo', ['operacao' => $operation]);
    }

    public function test(array $config): array
    {
        $this->need($config, ['agente_token' => 'a senha do agente']);
        if ($this->byBrowser($config)) {
            return [
                'ok' => true,
                'message' => 'Quem testa o agente é o navegador do caixa, porque o agente mora no computador dele. '
                    .'Abra o PDV naquele computador e use o botão Testar lá.',
                'agente' => $this->instruction($config, 'GET', '/status'),
            ];
        }
        $json = $this->get($config, '/status');

        return [
            'ok' => true,
            'message' => 'Agente respondeu'
                .(isset($json['versao']) ? ' (versão '.$json['versao'].')' : '')
                .(isset($json['pinpad']) ? ', pinpad '.(filter_var($json['pinpad'], FILTER_VALIDATE_BOOLEAN) ? 'conectado' : 'não conectado') : '')
                .'.',
            'agente_status' => $json,
        ];
    }

    private function operation(array $config, object $tx, string $op, string $pendingMessage): TefResult
    {
        $path = '/transacao/'.rawurlencode((string) $tx->provider_reference).'/'.$op;
        if ($this->byBrowser($config)) {
            return new TefResult(
                status: 'pending',
                reference: $tx->provider_reference,
                message: $pendingMessage,
                payload: ['agente' => $this->instruction($config, 'POST', $path), 'aguarda_retorno' => true],
            );
        }

        return $this->fromAgent($config, $this->post($config, $path), $tx->method);
    }

    private function byBrowser(array $config): bool
    {
        return (string) ($config['acesso'] ?? 'navegador') !== 'servidor';
    }

    /** O que o navegador do caixa deve chamar no agente. A senha nunca vai para a tela. */
    private function instruction(array $config, string $method, string $path, array $body = []): array
    {
        return array_filter([
            'url' => $this->base($config).$path,
            'method' => $method,
            'body' => $body ?: null,
            'auth_header' => 'X-OmniFlow-Agente',
            'timeout' => (int) ($config['tempo_limite_segundos'] ?? 180),
        ], fn ($v) => $v !== null);
    }

    private function base(array $config): string
    {
        $url = trim((string) ($config['agente_url'] ?? ''));

        return rtrim($url !== '' ? $url : 'http://127.0.0.1:'.self::PORTA_PADRAO, '/');
    }

    private function post(array $config, string $path, array $body = []): array
    {
        return $this->call(fn () => $this->agent($config)->post($this->base($config).$path, $body));
    }

    private function get(array $config, string $path): array
    {
        return $this->call(fn () => $this->agent($config)->get($this->base($config).$path));
    }

    private function agent(array $config)
    {
        $token = (string) ($config['agente_token'] ?? '');
        if ($token === '') {
            throw new TefException('Preencha a senha do agente no cadastro da maquininha.');
        }

        return $this->http((int) ($config['tempo_limite_segundos'] ?? 180))
            ->withHeaders(['X-OmniFlow-Agente' => $token])->asJson();
    }

    /**
     * Resposta do agente, no formato do protocolo:
     * situacao (aprovada, recusada, pendente, cancelada, desfeita, erro),
     * nsu, nsu_host, autorizacao, bandeira, final_cartao, adquirente,
     * terminal, forma, parcelas, mensagem, via_cliente, via_loja.
     */
    private function fromAgent(array $config, array $json, ?string $method = null, ?int $installments = null): TefResult
    {
        $raw = mb_strtolower((string) ($json['situacao'] ?? $json['status'] ?? ''));
        $status = match ($raw) {
            'aprovada', 'aprovado', 'approved' => 'approved',
            'recusada', 'recusado', 'declined' => 'declined',
            'cancelada', 'cancelado', 'cancelled' => 'cancelled',
            'desfeita', 'desfeito', 'undone' => 'undone',
            'expirada', 'expirado', 'expired' => 'expired',
            'erro', 'error' => 'error',
            default => 'pending',
        };
        $forma = mb_strtolower((string) ($json['forma'] ?? ''));

        return new TefResult(
            status: $status,
            reference: isset($json['referencia']) ? (string) $json['referencia'] : null,
            nsu: isset($json['nsu']) ? (string) $json['nsu'] : null,
            hostNsu: isset($json['nsu_host']) ? (string) $json['nsu_host'] : null,
            authorizationCode: isset($json['autorizacao']) ? (string) $json['autorizacao'] : null,
            brand: isset($json['bandeira']) ? (string) $json['bandeira'] : null,
            cardLast4: isset($json['final_cartao']) ? mb_substr(preg_replace('/\D/', '', (string) $json['final_cartao']) ?? '', -4) : null,
            acquirer: (string) ($json['adquirente'] ?? Brands::name((string) ($config['brand'] ?? ''))),
            terminalSerial: isset($json['terminal']) ? (string) $json['terminal'] : null,
            method: in_array($forma, ['credit', 'debit', 'pix', 'voucher'], true) ? $forma : $method,
            installments: isset($json['parcelas']) ? max(1, (int) $json['parcelas']) : $installments,
            message: isset($json['mensagem']) ? mb_substr((string) $json['mensagem'], 0, 300) : match ($status) {
                'approved' => 'Aprovado no pinpad.',
                'declined' => 'Recusado no pinpad.',
                default => 'Aguardando o pinpad.',
            },
            receiptCustomer: isset($json['via_cliente']) ? (string) $json['via_cliente'] : null,
            receiptMerchant: isset($json['via_loja']) ? (string) $json['via_loja'] : null,
            payload: $json,
        );
    }
}
