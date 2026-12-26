<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use App\Services\Pdv\FiscalService;
use Illuminate\Http\Client\Response;

/**
 * Webmania: NFC-e (modelo 65), NF-e (modelo 55) e NFS-e.
 *
 * São duas APIs diferentes no mesmo provedor, e por isso dois conjuntos de
 * credenciais no cadastro:
 *
 * - NFC-e e NF-e: REST API 1.0 em webmania.com.br/api/1/nfe/*, com quatro
 *   cabeçalhos de autenticação. Documentação: https://webmania.com.br/docs/rest-api-nfe/
 * - NFS-e: REST API 2.0 em api.webmania.com.br/2/nfse/*, com Bearer.
 *   Documentação: https://webmania.com.br/docs/rest-api-nfse/
 *
 * O certificado A1 fica no painel da Webmania, nunca aqui.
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

    public array $models = ['nfce', 'nfe', 'nfse'];

    public bool $offlineContingency = true;

    public array $correctionModels = ['nfe'];

    public array $disableModels = ['nfce', 'nfe'];

    /** API 1.0: NFC-e e NF-e. */
    public const BASE = 'https://webmania.com.br/api';

    /** API 2.0: NFS-e, com base e autenticação próprias. */
    public const NFSE_BASE = 'https://api.webmania.com.br/2';

    /** Situação da Webmania → situação do sistema. */
    public const STATUS = [
        'aprovado' => 'autorizado',
        'processamento' => 'processando_autorizacao',
        'processando' => 'processando_autorizacao',
        'processado' => 'processando_autorizacao',
        'agendado' => 'processando_autorizacao',
        'contingencia' => 'contingencia',
        'reprovado' => 'erro_autorizacao',
        'denegado' => 'denegado',
        'cancelado' => 'cancelado',
        'processando_cancelamento' => 'processando_cancelamento',
    ];

    public array $fields = [
        ['key' => 'webmania_consumer_key', 'label' => 'Consumer Key', 'type' => 'password', 'required' => true,
            'help' => 'Painel da Webmania › API › Credenciais (API 1.0, da NFC-e e da NF-e).'],
        ['key' => 'webmania_consumer_secret', 'label' => 'Consumer Secret', 'type' => 'password', 'required' => true],
        ['key' => 'webmania_access_token', 'label' => 'Access Token', 'type' => 'password', 'required' => true],
        ['key' => 'webmania_access_token_secret', 'label' => 'Access Token Secret', 'type' => 'password', 'required' => true],
        ['key' => 'webmania_classe_imposto', 'label' => 'Classe de imposto', 'type' => 'text', 'required' => true,
            'help' => 'O código da classe de imposto cadastrada no painel da Webmania (ela carrega CFOP, CST/CSOSN e alíquotas).'],
        ['key' => 'webmania_nfse_token', 'label' => 'Access Token da API 2.0 (NFS-e)', 'type' => 'password', 'required' => false,
            'help' => 'Só para emitir nota de serviço. É outro token, da API 2.0 da Webmania.'],
        ['key' => 'webmania_nfse_classe_imposto', 'label' => 'Classe de imposto da NFS-e', 'type' => 'text', 'required' => false,
            'help' => 'Classe de imposto do serviço no painel da Webmania. Vazio usa a mesma da NFC-e.'],
    ];

    public function issue(FiscalSale $sale, string $model): array
    {
        $this->supports($model);
        $c = $sale->config;
        if ($model === 'nfse') {
            $res = $this->nfseApi($c)->post(self::NFSE_BASE.'/nfse/emissao', $this->nfsePayload($sale));

            return $this->readNfse($res, $c, $this->ref($sale->order, $model));
        }
        $res = $this->api($c)->post(self::BASE.'/1/nfe/emissao/', $this->payload($sale, $model));

        return $this->read($res, $c, $model, $this->ref($sale->order, $model));
    }

    public function refresh(object $order, object $config, array $fiscal): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, $model));
        if ($model === 'nfse') {
            $id = (string) ($fiscal['uuid'] ?? $fiscal['ref'] ?? '');
            if ($id === '') {
                $this->misconfigured('a nota de serviço não tem uuid para consultar.');
            }
            $res = $this->nfseApi($config)->get(self::NFSE_BASE.'/nfse/consulta/'.urlencode($id));

            return $this->readNfse($res, $config, $ref, $fiscal);
        }
        $key = $this->identify($fiscal);
        if (! $key) {
            $this->misconfigured('a nota não tem uuid nem chave para consultar.');
        }
        $res = $this->api($config)->get(self::BASE.'/1/nfe/consulta/', $key);

        return $this->read($res, $config, $model, $ref, $fiscal);
    }

    public function cancel(object $order, object $config, array $fiscal, string $reason): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, $model));
        if ($model === 'nfse') {
            $id = (string) ($fiscal['uuid'] ?? '');
            if ($id === '') {
                $this->misconfigured('a nota de serviço não tem uuid para cancelar.');
            }
            // motivo 1 = erro na emissão, que é o caso de cancelamento pelo PDV.
            $res = $this->nfseApi($config)->put(self::NFSE_BASE.'/nfse/cancelar', [
                'uuid' => $id, 'motivo' => 1, 'justificativa' => $reason,
            ]);

            return $this->readNfse($res, $config, $ref, $fiscal);
        }
        $key = $this->identify($fiscal);
        if (! $key) {
            $this->misconfigured('a nota não tem uuid nem chave para cancelar.');
        }
        $res = $this->api($config)->put(self::BASE.'/1/nfe/cancelar/', $key + ['motivo' => $reason]);

        return $this->read($res, $config, $model, $ref, $fiscal);
    }

    /** POST /1/nfe/cartacorrecao/ com a chave (ou uuid), o texto e o número do evento. */
    public function correct(object $order, object $config, array $fiscal, string $text, int $sequence): array
    {
        $key = $this->identify($fiscal);
        if (! $key) {
            $this->misconfigured('a nota não tem uuid nem chave para a carta de correção.');
        }
        $res = $this->api($config)->post(self::BASE.'/1/nfe/cartacorrecao/', $key + [
            'correcao' => $text, 'evento' => $sequence, 'ambiente' => $this->ambiente($config),
        ]);
        $j = $res->json() ?: [];
        $ok = empty($j['error']) && ($j['status'] ?? null) === 'aprovado';

        return array_filter([
            'status' => $ok ? 'autorizado' : 'erro_autorizacao',
            'mensagem' => $this->plain($j['error'] ?? null) ?? (! $ok ? $this->plain($j['log'] ?? null) ?? 'HTTP '.$res->status() : null),
            'sequencia' => (int) ($j['evento'] ?? $sequence),
            'xml_url' => $j['xml'] ?? null,
            'pdf_url' => $j['dacce'] ?? null,
        ], fn ($v) => $v !== null);
    }

    /** PUT /1/nfe/inutilizar/: modelo 1 = NF-e, 2 = NFC-e; a faixa vai como "101-109". */
    public function disable(object $config, string $model, string $serie, int $from, int $to, string $reason): array
    {
        $res = $this->api($config)->put(self::BASE.'/1/nfe/inutilizar/', [
            'sequencia' => $from === $to ? (string) $from : $from.'-'.$to,
            'motivo' => $reason,
            'ambiente' => $this->ambiente($config),
            'serie' => $serie,
            'modelo' => $model === 'nfe' ? 1 : 2,
        ]);
        $j = $res->json() ?: [];
        // A Webmania responde só com o XML do protocolo quando dá certo; erro vem em "error".
        $ok = empty($j['error']) && ! empty($j['xml']);

        return array_filter([
            'status' => $ok ? 'autorizado' : 'erro_autorizacao',
            'mensagem' => $this->plain($j['error'] ?? null) ?? (! $ok ? $this->plain($j['log'] ?? null) ?? 'HTTP '.$res->status() : null),
            'xml_url' => $j['xml'] ?? null,
        ], fn ($v) => $v !== null);
    }

    /** Texto de erro ou log da Webmania, que às vezes vem como objeto. */
    private function plain(mixed $v): ?string
    {
        if ($v === null || $v === '' || $v === []) {
            return null;
        }

        return mb_substr(is_string($v) ? $v : json_encode($v, JSON_UNESCAPED_UNICODE), 0, 500);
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
        $nfse = '';
        if (! empty($config->webmania_nfse_token)) {
            $s = $this->nfseApi($config)->get(self::NFSE_BASE.'/nfse/status');
            $nfse = $s->status() === 401
                ? ' O token da NFS-e foi recusado.'
                : ' Token da NFS-e aceito'.(isset($s->json()['status']) ? ($s->json()['status'] ? ' e o município está homologado.' : ', mas o município ainda não está homologado para NFS-e.') : '.');
        }

        return [
            'ok' => true,
            'message' => 'Credenciais aceitas pela Webmania.'.($validade ? ' Certificado A1 válido até '.$validade.'.' : '').$nfse,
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

    /** A API 2.0 (NFS-e) tem token próprio: Bearer, não os quatro cabeçalhos. */
    private function nfseApi(object $c)
    {
        $token = trim((string) ($c->webmania_nfse_token ?? ''));
        if ($token === '') {
            $this->misconfigured('falta o Access Token da API 2.0, que é o que emite a nota de serviço.');
        }

        return $this->http()->withToken($token)->asJson();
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
            'presenca' => 1, // operação presencial: a venda é no balcão
            'modalidade_frete' => 9, // sem ocorrência de transporte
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
            'ambiente' => $this->ambiente($sale->config),
            'modelo' => $model === 'nfe' ? 'nfe' : 'nfce',
            'operacao' => (int) $sale->tipo(), // 1 saída, 0 entrada
            'natureza_operacao' => $sale->natureza($model),
            'finalidade' => (int) $sale->finalidade(),
            'produtos' => $produtos,
            'pedido' => $pedido,
        ];
        if ($refs = $sale->referencias()) {
            $body['nfe_referenciada'] = $refs[0];
        }
        if ($info = $sale->informacoes()) {
            $body['informacoes_complementares'] = $info;
        }
        if (! $sale->consumidorFinal()) {
            $body['pedido']['consumidor_final'] = 0;
        }
        $cliente = $this->cliente($sale, $model);
        if ($cliente) {
            $body['cliente'] = $cliente;
        }
        if (! empty($sale->config->tenant_id)) {
            $body['url_notificacao'] = FiscalService::webhookUrl((string) $sale->config->tenant_id);
        }

        return $body;
    }

    /**
     * Destinatário. Na NFC-e ele é opcional; na NF-e a Webmania exige o
     * endereço completo, então o que falta é dito em português, campo por campo.
     */
    private function cliente(FiscalSale $sale, string $model): array
    {
        $a = $sale->customer;
        if ($model !== 'nfe') {
            if (! $sale->document) {
                return [];
            }
            $base = $sale->isCompany()
                ? ['cnpj' => $sale->document, 'razao_social' => mb_substr((string) ($sale->name ?: 'CONSUMIDOR'), 0, 60)]
                : ['cpf' => $sale->document, 'nome_completo' => mb_substr((string) ($sale->name ?: 'CONSUMIDOR'), 0, 60)];

            return $base + array_filter([
                'endereco' => $a['logradouro'] ?? null,
                'numero' => $a['numero'] ?? null,
                'bairro' => $a['bairro'] ?? null,
                'cidade' => $a['municipio'] ?? null,
                'uf' => $a['uf'] ?? null,
                'cep' => $a['cep'] ?? null,
            ], fn ($v) => $v !== null && $v !== '');
        }

        $faltando = [];
        if (! $sale->document) {
            $faltando[] = 'CPF ou CNPJ';
        }
        if (! trim((string) $sale->name)) {
            $faltando[] = 'nome ou razão social';
        }
        foreach (['logradouro' => 'endereço', 'bairro' => 'bairro', 'municipio' => 'cidade', 'uf' => 'UF', 'cep' => 'CEP'] as $key => $label) {
            if (trim((string) ($a[$key] ?? '')) === '') {
                $faltando[] = $label;
            }
        }
        if ($faltando) {
            $this->misconfigured('a NF-e exige o destinatário completo. Falta: '.implode(', ', $faltando).'.');
        }
        $base = $sale->isCompany()
            ? ['cnpj' => $sale->document, 'razao_social' => mb_substr((string) $sale->name, 0, 60)]
            : ['cpf' => $sale->document, 'nome_completo' => mb_substr((string) $sale->name, 0, 60)];

        return $base + array_filter([
            'ie' => $a['ie'] ?? null,
            'endereco' => mb_substr((string) $a['logradouro'], 0, 60),
            'numero' => (string) ($a['numero'] ?? 'S/N'),
            'complemento' => $a['complemento'] ?? null,
            'bairro' => mb_substr((string) $a['bairro'], 0, 60),
            'cidade' => mb_substr((string) $a['municipio'], 0, 60),
            'uf' => mb_strtoupper(mb_substr((string) $a['uf'], 0, 2)),
            'cep' => FiscalCodes::digits((string) $a['cep']),
            'email' => $a['email'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');
    }

    /** Corpo da NFS-e (API 2.0): um RPS com o serviço e o tomador. */
    public function nfsePayload(FiscalSale $sale): array
    {
        $c = $sale->config;
        $classe = trim((string) ($c->webmania_nfse_classe_imposto ?: ($c->webmania_classe_imposto ?? '')));
        if ($classe === '') {
            $this->misconfigured('falta a classe de imposto do serviço, cadastrada no painel da Webmania.');
        }
        // A discriminação é o que o tomador lê na nota: os itens da venda, um por linha.
        $linhas = [];
        foreach ($sale->items as $i) {
            $linhas[] = $sale->money($i['quantidade']).' x '.$i['descricao'].' - R$ '.$sale->money($i['valor_bruto'] - $i['desconto']);
        }
        $rps = ['servico' => array_filter([
            'discriminacao' => mb_substr(implode("\n", $linhas) ?: 'Prestação de serviço', 0, 2000),
            'valor_servicos' => $sale->money($sale->total),
            'classe_imposto' => $classe,
        ], fn ($v) => $v !== null && $v !== '')];

        $tomador = $this->tomador($sale);
        if ($tomador) {
            $rps['tomador'] = $tomador;
        }
        $body = [
            'ID' => mb_substr((string) $sale->order->id, 0, 15),
            'ambiente' => $this->ambiente($c),
            'rps' => [$rps],
        ];
        if (! empty($c->tenant_id)) {
            $body['url_notificacao'] = FiscalService::webhookUrl((string) $c->tenant_id);
        }

        return $body;
    }

    /** Tomador da NFS-e: pessoa jurídica exige endereço, pessoa física não. */
    private function tomador(FiscalSale $sale): array
    {
        if (! $sale->document) {
            return [];
        }
        $a = $sale->customer;
        if (! $sale->isCompany()) {
            return array_filter([
                'cpf' => $sale->document,
                'nome_completo' => mb_substr((string) ($sale->name ?: 'CONSUMIDOR'), 0, 150),
                'email' => $a['email'] ?? null,
            ], fn ($v) => $v !== null && $v !== '');
        }
        $faltando = [];
        if (! trim((string) $sale->name)) {
            $faltando[] = 'razão social';
        }
        foreach (['logradouro' => 'endereço', 'numero' => 'número', 'bairro' => 'bairro', 'municipio' => 'cidade', 'uf' => 'UF', 'cep' => 'CEP'] as $key => $label) {
            if (trim((string) ($a[$key] ?? '')) === '') {
                $faltando[] = $label;
            }
        }
        if ($faltando) {
            $this->misconfigured('a NFS-e para empresa exige o tomador completo. Falta: '.implode(', ', $faltando).'.');
        }

        return array_filter([
            'cnpj' => $sale->document,
            'razao_social' => mb_substr((string) $sale->name, 0, 150),
            'im' => $a['im'] ?? null,
            'endereco' => mb_substr((string) $a['logradouro'], 0, 125),
            'numero' => (string) $a['numero'],
            'complemento' => $a['complemento'] ?? null,
            'bairro' => mb_substr((string) $a['bairro'], 0, 60),
            'cidade' => mb_substr((string) $a['municipio'], 0, 60),
            'uf' => mb_strtoupper(mb_substr((string) $a['uf'], 0, 2)),
            'cep' => FiscalCodes::digits((string) $a['cep']),
            'email' => $a['email'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');
    }

    private function ambiente(object $c): int
    {
        return ($c->ambiente ?? 'homologacao') === 'producao' ? 1 : 2;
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

    /** Resposta da API 2.0 (NFS-e), que tem nomes próprios de campo. */
    private function readNfse(Response $res, object $c, string $ref, array $previous = []): array
    {
        $j = $res->json() ?: [];
        $row = isset($j[0]) && is_array($j[0]) ? $j[0] : $j;
        // No lote, a situação de cada nota vem em info_nfse[].
        if (isset($row['info_nfse'][0]) && is_array($row['info_nfse'][0])) {
            $row = $row['info_nfse'][0] + $row;
        }
        $raw = mb_strtolower((string) ($row['status'] ?? ''));
        $error = $row['error'] ?? $j['error'] ?? null;
        $status = self::STATUS[$raw] ?? ($error || ! $res->successful() ? 'erro' : 'processando_autorizacao');

        return array_filter([
            'provider' => 'webmania',
            'modelo' => 'nfse',
            'ambiente' => $c->ambiente,
            'ref' => $ref,
            'uuid' => $row['uuid'] ?? ($previous['uuid'] ?? null),
            'status' => $status,
            'status_sefaz' => $row['status'] ?? null,
            'mensagem' => $this->message($status, $row, $error, $res->status()),
            'chave' => $row['chave'] ?? ($previous['chave'] ?? null),
            'codigo_verificacao' => $row['codigo_verificacao'] ?? ($previous['codigo_verificacao'] ?? null),
            'numero' => isset($row['numero']) ? (string) $row['numero'] : null,
            'serie' => isset($row['serie_rps']) ? (string) $row['serie_rps'] : null,
            'danfe_url' => $row['pdf_nfse'] ?? ($row['pdf_rps'] ?? null),
            'xml_url' => $row['xml'] ?? null,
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
        foreach (['motivo', 'log'] as $field) {
            if (! empty($row[$field]) && is_string($row[$field])) {
                return mb_substr((string) $row[$field], 0, 400);
            }
        }

        return $httpStatus >= 400 ? 'HTTP '.$httpStatus : null;
    }
}
