<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use App\Services\Pdv\FiscalService;
use Illuminate\Http\Client\Response;

/**
 * Webmania: NFC-e (modelo 65) e NF-e (modelo 55) pela REST API, com quatro
 * cabeçalhos de autenticação. O certificado A1 fica no painel da Webmania.
 *
 * Documentação: https://webmania.com.br/docs/rest-api-nfe/
 *
 * O motivo de ela existir aqui é a **contingência offline de verdade**: quando a
 * SEFAZ cai, a Webmania emite a NFC-e offline e devolve o XML e o DANFE na mesma
 * resposta, para entregar ao cliente na hora, e transmite sozinha depois (ela
 * consulta a SEFAZ a cada minuto, em até 24 horas). Não existe campo para o
 * sistema forçar esse modo, e isso é melhor: quem decide é o estado da SEFAZ.
 *
 * Enquanto a situação for "processamento" ou "contingencia", a nota NÃO é
 * reenviada: a mesma venda é consultada pelo uuid. Reenviar duplicaria a nota.
 */
final class WebmaniaDriver extends FiscalDriver
{
    public string $label = 'Webmania';

    public array $models = ['nfce', 'nfe'];

    public bool $offlineContingency = true;

    public const BASE = 'https://webmania.com.br/api';

    /** Situação da Webmania → situação do sistema. */
    public const STATUS = [
        'aprovado' => 'autorizado',
        'processamento' => 'processando_autorizacao',
        'contingencia' => 'contingencia',
        'reprovado' => 'erro_autorizacao',
        'denegado' => 'denegado',
        'cancelado' => 'cancelado',
        'processando_cancelamento' => 'processando_cancelamento',
    ];

    public array $fields = [
        ['key' => 'webmania_consumer_key', 'label' => 'Consumer Key', 'type' => 'password', 'required' => true,
            'help' => 'Painel da Webmania › API › Credenciais.'],
        ['key' => 'webmania_consumer_secret', 'label' => 'Consumer Secret', 'type' => 'password', 'required' => true],
        ['key' => 'webmania_access_token', 'label' => 'Access Token', 'type' => 'password', 'required' => true],
        ['key' => 'webmania_access_token_secret', 'label' => 'Access Token Secret', 'type' => 'password', 'required' => true],
        ['key' => 'webmania_classe_imposto', 'label' => 'Classe de imposto', 'type' => 'text', 'required' => true,
            'help' => 'O código da classe de imposto cadastrada no painel da Webmania (ela carrega CFOP, CST/CSOSN e alíquotas).'],
    ];

    public function issue(FiscalSale $sale, string $model): array
    {
        $this->supports($model);
        $c = $sale->config;
        $res = $this->api($c)->post(self::BASE.'/1/nfe/emissao/', $this->payload($sale, $model));

        return $this->read($res, $c, $model, $this->ref($sale->order, $model));
    }

    public function refresh(object $order, object $config, array $fiscal): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $key = $this->identify($fiscal);
        if (! $key) {
            $this->misconfigured('a nota não tem uuid nem chave para consultar.');
        }
        $res = $this->api($config)->get(self::BASE.'/1/nfe/consulta/', $key);

        return $this->read($res, $config, $model, (string) ($fiscal['ref'] ?? $this->ref($order, $model)), $fiscal);
    }

    public function cancel(object $order, object $config, array $fiscal, string $reason): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $key = $this->identify($fiscal);
        if (! $key) {
            $this->misconfigured('a nota não tem uuid nem chave para cancelar.');
        }
        $res = $this->api($config)->put(self::BASE.'/1/nfe/cancelar/', $key + ['motivo' => $reason]);

        return $this->read($res, $config, $model, (string) ($fiscal['ref'] ?? $this->ref($order, $model)), $fiscal);
    }

    public function test(object $config): array
    {
        foreach (['webmania_consumer_key', 'webmania_consumer_secret', 'webmania_access_token', 'webmania_access_token_secret'] as $f) {
            if (empty($config->{$f})) {
                $this->misconfigured('faltam as credenciais da API.');
            }
        }
        $res = $this->api($config)->get(self::BASE.'/1/nfe/certificado/');
        if ($res->status() === 401) {
            $this->misconfigured('as credenciais da API foram recusadas.');
        }
        $j = $res->json() ?: [];
        $validade = $j['vencimento'] ?? $j['validade'] ?? null;

        return [
            'ok' => true,
            'message' => 'Credenciais aceitas pela Webmania.'.($validade ? ' Certificado A1 válido até '.$validade.'.' : ''),
        ];
    }

    private function api(object $c)
    {
        return $this->http()->withHeaders([
            'X-Consumer-Key' => (string) $c->webmania_consumer_key,
            'X-Consumer-Secret' => (string) $c->webmania_consumer_secret,
            'X-Access-Token' => (string) $c->webmania_access_token,
            'X-Access-Token-Secret' => (string) $c->webmania_access_token_secret,
        ])->asJson();
    }

    /** Como identificar a nota nas chamadas seguintes: a chave tem prioridade sobre o uuid. */
    private function identify(array $fiscal): array
    {
        if (! empty($fiscal['chave'])) {
            return ['chave' => (string) $fiscal['chave']];
        }

        return ! empty($fiscal['uuid']) ? ['uuid' => (string) $fiscal['uuid']] : [];
    }

    /** Corpo da nota no formato da Webmania. */
    public function payload(FiscalSale $sale, string $model): array
    {
        $classe = trim((string) ($sale->config->webmania_classe_imposto ?? ''));
        if ($classe === '') {
            $this->misconfigured('falta a classe de imposto cadastrada no painel da Webmania.');
        }

        $produtos = [];
        foreach ($sale->items as $i) {
            $produtos[] = array_filter([
                'nome' => $i['descricao'],
                'codigo' => $i['codigo'],
                'ncm' => $i['ncm'],
                'origem' => $i['origem'],
                'quantidade' => $sale->money($i['quantidade']),
                'subtotal' => $sale->money($i['valor_unitario']),
                'total' => $sale->money($i['valor_bruto'] - $i['desconto']),
                'classe_imposto' => $classe,
                'codigo_barras' => $i['gtin'],
            ], fn ($v) => $v !== null && $v !== '');
        }

        // Os pagamentos vão em arrays paralelos: um índice por pagamento.
        $pedido = [
            'pagamento' => [],
            'forma_pagamento' => [],
            'valor_pagamento' => [],
            'tipo_integracao' => [],
            'total' => $sale->money($sale->total),
        ];
        $cartao = ['bandeira' => [], 'autorizacao' => [], 'cnpj_credenciadora' => [], 'id_terminal_pag' => []];
        foreach ($sale->payments as $p) {
            $pedido['pagamento'][] = 0; // à vista: o PDV só fecha a venda recebida
            $pedido['forma_pagamento'][] = $p['tpag'];
            $pedido['valor_pagamento'][] = $sale->money($p['valor']);
            $pedido['tipo_integracao'][] = $p['integrado'] ? 1 : 2;
            $card = in_array($p['tpag'], FiscalCodes::CARD_TPAG, true);
            $cartao['bandeira'][] = $card ? (string) ($p['bandeira'] ?? '') : '';
            $cartao['autorizacao'][] = $card ? mb_substr((string) ($p['autorizacao'] ?? ''), 0, 128) : '';
            $cartao['cnpj_credenciadora'][] = $card ? (string) ($p['credenciadora'] ?? '') : '';
            $cartao['id_terminal_pag'][] = $card ? mb_substr((string) ($p['terminal'] ?? ''), 0, 40) : '';
        }
        // Só manda o bloco do cartão se algum pagamento realmente tiver esse dado.
        foreach ($cartao as $field => $values) {
            if (array_filter($values, fn ($v) => $v !== '')) {
                $pedido[$field] = $values;
            }
        }

        $body = [
            'ID' => mb_substr((string) $sale->order->id, 0, 15),
            'ambiente' => ($sale->config->ambiente ?? 'homologacao') === 'producao' ? 1 : 2,
            'modelo' => $model === 'nfe' ? 'nfe' : 'nfce',
            'finalidade' => 1,
            'produtos' => $produtos,
            'pedido' => $pedido,
        ];
        if ($sale->document) {
            $cliente = $sale->isCompany()
                ? ['cnpj' => $sale->document, 'razao_social' => mb_substr((string) ($sale->name ?: 'CONSUMIDOR'), 0, 60)]
                : ['cpf' => $sale->document, 'nome_completo' => mb_substr((string) ($sale->name ?: 'CONSUMIDOR'), 0, 60)];
            $body['cliente'] = $cliente + array_filter([
                'endereco' => $sale->customer['logradouro'] ?? null,
                'numero' => $sale->customer['numero'] ?? null,
                'bairro' => $sale->customer['bairro'] ?? null,
                'cidade' => $sale->customer['municipio'] ?? null,
                'uf' => $sale->customer['uf'] ?? null,
                'cep' => $sale->customer['cep'] ?? null,
            ], fn ($v) => $v !== null && $v !== '');
        }
        if (! empty($sale->config->tenant_id)) {
            $body['url_notificacao'] = FiscalService::webhookUrl((string) $sale->config->tenant_id);
        }

        return $body;
    }

    /**
     * Resposta da Webmania no formato normalizado.
     *
     * Atenção: a Webmania devolve HTTP 200 com o campo "error" em parte das
     * validações, então sucesso de HTTP não é sucesso de nota.
     */
    private function read(Response $res, object $c, string $model, string $ref, array $previous = []): array
    {
        $j = $res->json() ?: [];
        $row = isset($j[0]) && is_array($j[0]) ? $j[0] : $j; // consulta por ID devolve lista
        $raw = mb_strtolower((string) ($row['status'] ?? ''));
        $error = $row['error'] ?? $j['error'] ?? null;
        $status = self::STATUS[$raw] ?? ($error || ! $res->successful() ? 'erro' : 'processando_autorizacao');

        return array_filter([
            'provider' => 'webmania',
            'modelo' => $model,
            'ambiente' => $c->ambiente,
            'ref' => $ref,
            'uuid' => $row['uuid'] ?? ($previous['uuid'] ?? null),
            'status' => $status,
            'status_sefaz' => $row['status'] ?? null,
            'mensagem' => $this->message($status, $row, $error, $res->status()),
            'chave' => $row['chave'] ?? ($previous['chave'] ?? null),
            'numero' => isset($row['nfe']) ? (string) $row['nfe'] : null,
            'serie' => isset($row['serie']) ? (string) $row['serie'] : null,
            'danfe_url' => $row['danfe'] ?? null,
            'xml_url' => $row['xml'] ?? ($row['xml_cancelamento'] ?? null),
            // Sempre presente (inclusive false) para a consulta seguinte apagar a marca.
            'contingencia' => $status === 'contingencia',
        ], fn ($v) => $v !== null);
    }

    private function message(string $status, array $row, mixed $error, int $httpStatus): ?string
    {
        if (is_string($error) && $error !== '') {
            return mb_substr($error, 0, 400);
        }
        if (is_array($error)) {
            return mb_substr(implode(' ', array_map(fn ($e) => is_string($e) ? $e : json_encode($e, JSON_UNESCAPED_UNICODE), $error)), 0, 400);
        }
        if ($status === 'contingencia') {
            return 'Nota emitida em contingência offline: entregue o DANFE ao cliente. A Webmania transmite à SEFAZ sozinha quando ela voltar.';
        }
        if (! empty($row['motivo'])) {
            return mb_substr((string) $row['motivo'], 0, 400);
        }

        return $httpStatus >= 400 ? 'HTTP '.$httpStatus : null;
    }
}
