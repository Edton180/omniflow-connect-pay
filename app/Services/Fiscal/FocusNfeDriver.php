<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Focus NFe: NFC-e (modelo 65) e NF-e (modelo 55) pela API v2, com autenticação
 * básica no token. O certificado A1 e o CSC ficam no painel da Focus NFe.
 *
 * Documentação: https://doc.focusnfe.com.br/reference/introducao
 *
 * Cada modelo tem o seu caminho (/v2/nfce e /v2/nfe) e o corpo é plano: o
 * destinatário são campos da raiz, não um objeto. A emissão pode voltar já
 * autorizada (síncrona) ou em processamento, e a consulta resolve o resto.
 * Contingência offline não é oferecida pela API: se a SEFAZ cair, a nota fica
 * pendente e o sistema reenvia.
 *
 * A Focus NFe também emite NFS-e, mas por município, com campos próprios de cada
 * prefeitura: isso não entrou aqui, e a nota de serviço sai pela Webmania.
 */
final class FocusNfeDriver extends FiscalDriver
{
    public string $label = 'Focus NFe';

    public array $models = ['nfce', 'nfe'];

    public bool $offlineContingency = false;

    public array $correctionModels = ['nfe'];

    public array $disableModels = ['nfce', 'nfe'];

    public array $fields = [
        ['key' => 'nfe_api_key', 'label' => 'Token da API', 'type' => 'password', 'required' => true,
            'help' => 'Painel da Focus NFe › Empresas › Token. Use o token do mesmo ambiente escolhido acima.'],
    ];

    public function issue(FiscalSale $sale, string $model): array
    {
        $this->supports($model);
        $c = $sale->config;
        $ref = $this->ref($sale->order, $model);
        $res = $this->api($c)->post($this->base($c).'/v2/'.$this->path($model).'?ref='.urlencode($ref), $this->payload($sale, $model));

        return $this->read($res, $c, $model, $ref);
    }

    public function refresh(object $order, object $config, array $fiscal): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, $model));
        $res = $this->api($config)->get($this->base($config).'/v2/'.$this->path($model).'/'.urlencode($ref));

        return $this->read($res, $config, $model, $ref);
    }

    public function cancel(object $order, object $config, array $fiscal, string $reason): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, $model));
        $res = $this->api($config)->send('DELETE', $this->base($config).'/v2/'.$this->path($model).'/'.urlencode($ref), [
            'json' => ['justificativa' => $reason],
        ]);

        return $this->read($res, $config, $model, $ref);
    }

    /** POST /v2/nfe/{referencia}/carta_correcao, síncrono. A última carta vale. */
    public function correct(object $order, object $config, array $fiscal, string $text, int $sequence): array
    {
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, 'nfe'));
        $res = $this->api($config)->post($this->base($config).'/v2/nfe/'.urlencode($ref).'/carta_correcao', ['correcao' => $text]);
        $j = $res->json() ?: [];
        $host = $this->base($config);

        return array_filter([
            'status' => ($j['status'] ?? null) === 'autorizado' ? 'autorizado' : 'erro_autorizacao',
            'mensagem' => $j['mensagem_sefaz'] ?? $j['mensagem'] ?? (! $res->successful() ? 'HTTP '.$res->status() : null),
            'sequencia' => (int) ($j['numero_carta_correcao'] ?? $sequence),
            'xml_url' => ! empty($j['caminho_xml_carta_correcao']) ? $host.$j['caminho_xml_carta_correcao'] : null,
            'pdf_url' => ! empty($j['caminho_pdf_carta_correcao']) ? $host.$j['caminho_pdf_carta_correcao'] : null,
        ], fn ($v) => $v !== null);
    }

    /** POST /v2/nfe/inutilizacao ou /v2/nfce/inutilizacao, síncrono. */
    public function disable(object $config, string $model, string $serie, int $from, int $to, string $reason): array
    {
        $res = $this->api($config)->post($this->base($config).'/v2/'.$this->path($model).'/inutilizacao', [
            'cnpj' => FiscalCodes::digits((string) $config->cnpj),
            'serie' => $serie,
            'numero_inicial' => (string) $from,
            'numero_final' => (string) $to,
            'justificativa' => $reason,
        ]);
        $j = $res->json() ?: [];

        return array_filter([
            'status' => ($j['status'] ?? null) === 'autorizado' ? 'autorizado' : 'erro_autorizacao',
            'mensagem' => $j['mensagem_sefaz'] ?? $j['mensagem'] ?? (! $res->successful() ? 'HTTP '.$res->status() : null),
            'xml_url' => ! empty($j['caminho_xml']) ? $this->base($config).$j['caminho_xml'] : null,
        ], fn ($v) => $v !== null);
    }

    public function test(object $config): array
    {
        if (! $config->nfe_api_key) {
            $this->misconfigured('falta o token da API.');
        }
        // A consulta de uma referência que não existe já prova o token: 404 com token
        // válido, 401 ou 403 com token errado.
        $res = $this->api($config)->get($this->base($config).'/v2/nfce/omniflow-teste-de-token');
        if (in_array($res->status(), [401, 403], true)) {
            $this->misconfigured('o token da API foi recusado ('.$res->status().').');
        }

        return ['ok' => true, 'message' => 'Token aceito pela Focus NFe ('.($config->ambiente === 'producao' ? 'produção' : 'homologação').').'];
    }

    public function sendLogo(object $config, ?string $png): array
    {
        $panel = ' Coloque a logo no painel da Focus NFe: Empresas › editar a empresa › Logo (PNG até 200x200).';
        if (! $config->nfe_api_key || ! $config->cnpj) {
            return ['ok' => false, 'message' => 'Falta o token ou o CNPJ em Configurações › Fiscal.'];
        }
        // A API de empresas só existe em produção; acha o cadastro pelo CNPJ e troca só a logo
        $api = Http::withBasicAuth((string) $config->nfe_api_key, '')->acceptJson()->timeout(30);
        $found = $api->get('https://api.focusnfe.com.br/v2/empresas', ['cnpj' => FiscalCodes::digits((string) $config->cnpj)]);
        $id = $found->successful() ? ($found->json('0.id') ?? null) : null;
        if (! $id) {
            return ['ok' => false, 'message' => 'A Focus NFe não deixou este token mudar o cadastro da empresa ('.$found->status().').'.$panel];
        }
        $res = $api->put('https://api.focusnfe.com.br/v2/empresas/'.$id, $png === null ? ['delete_logo' => true] : ['arquivo_logo_base64' => base64_encode($png)]);

        return $res->successful()
            ? ['ok' => true, 'message' => $png === null ? 'Logo retirada das notas na Focus NFe.' : 'Logo enviada para as notas da Focus NFe.']
            : ['ok' => false, 'message' => 'A Focus NFe recusou a logo ('.$res->status().': '.mb_substr((string) ($res->json('mensagem') ?? ''), 0, 200).').'.$panel];
    }

    /** Caminho do modelo na API v2. */
    private function path(string $model): string
    {
        return $model === 'nfe' ? 'nfe' : 'nfce';
    }

    public function base(object $c): string
    {
        return $c->ambiente === 'producao' ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br';
    }

    private function api(object $c)
    {
        return Http::withBasicAuth((string) $c->nfe_api_key, '')->acceptJson()->timeout(60);
    }

    /** Corpo da nota no formato da Focus NFe (campos planos, inclusive o destinatário). */
    public function payload(FiscalSale $sale, string $model = 'nfce'): array
    {
        $items = [];
        foreach ($sale->items as $i) {
            $row = [
                'numero_item' => (string) $i['numero'],
                'codigo_produto' => $i['codigo'],
                'descricao' => $i['descricao'],
                'codigo_ncm' => $i['ncm'],
                'cfop' => $i['cfop'],
                'unidade_comercial' => $i['unidade'],
                'quantidade_comercial' => $i['quantidade'],
                'valor_unitario_comercial' => $i['valor_unitario'],
                'unidade_tributavel' => $i['unidade'],
                'quantidade_tributavel' => $i['quantidade'],
                'valor_unitario_tributavel' => $i['valor_unitario'],
                'valor_bruto' => $i['valor_bruto'],
                'icms_origem' => $i['origem'],
                'icms_situacao_tributaria' => $i['cst'],
            ];
            if ($i['gtin']) {
                $row['codigo_barras_comercial'] = $i['gtin'];
                $row['codigo_barras_tributavel'] = $i['gtin'];
            }
            if ($i['desconto'] > 0) {
                $row['valor_desconto'] = $i['desconto'];
            }
            if ($t = $sale->ibsCbs['items'][$i['numero']] ?? null) {
                $row += [
                    'ibs_cbs_situacao_tributaria' => $t['cst'],
                    'ibs_cbs_classificacao_tributaria' => $t['cclass_trib'],
                    'ibs_cbs_base_calculo' => $t['base'],
                    'cbs_aliquota' => $t['nominal']['cbs'],
                    'cbs_valor' => $t['cbs'],
                    'ibs_uf_aliquota' => $t['nominal']['ibs_uf'],
                    'ibs_uf_valor' => $t['ibs_uf'],
                    'ibs_mun_aliquota' => $t['nominal']['ibs_mun'],
                    'ibs_mun_valor' => $t['ibs_mun'],
                    'ibs_valor_total' => $t['ibs'],
                ];
                // CST 200: grupo de redução (percentual e alíquota efetiva de cada imposto)
                foreach ($t['reducao'] ?? [] as $k => $r) {
                    $row[$k.'_percentual_reducao_aliquota'] = $r['percentual'];
                    $row[$k.'_aliquota_efetiva'] = $r['efetiva'];
                }
            }
            $items[] = $row;
        }

        $pays = [];
        foreach ($sale->payments as $p) {
            $pay = ['forma_pagamento' => $p['tpag'], 'valor_pagamento' => $p['valor']];
            if (in_array($p['tpag'], FiscalCodes::CARD_TPAG, true)) {
                $pay['tipo_integracao'] = $p['integrado'] ? '1' : '2';
                if ($p['bandeira']) {
                    $pay['bandeira_operadora'] = $p['bandeira'];
                }
                if ($p['autorizacao']) {
                    $pay['numero_autorizacao'] = mb_substr($p['autorizacao'], 0, 20);
                }
                if ($p['credenciadora']) {
                    $pay['cnpj_credenciadora'] = $p['credenciadora'];
                }
            }
            $pays[] = $pay;
        }

        $body = [
            'cnpj_emitente' => FiscalCodes::digits((string) $sale->config->cnpj),
            'data_emissao' => now()->setTimezone('America/Sao_Paulo')->format('Y-m-d\TH:i:sP'),
            'natureza_operacao' => $sale->natureza($model),
            'tipo_documento' => $sale->tipo(), // 1 saída, 0 entrada
            'finalidade_emissao' => $sale->finalidade(), // 1 normal, 4 devolução
            'consumidor_final' => $sale->consumidorFinal() ? '1' : '0',
            'presenca_comprador' => '1', // operação presencial
            'modalidade_frete' => '9',
            'local_destino' => '1',
            'indicador_inscricao_estadual_destinatario' => '9',
            'items' => $items,
            'formas_pagamento' => $pays,
        ];
        if ($refs = $sale->referencias()) {
            $body['notas_referenciadas'] = array_map(fn ($k) => ['chave_nfe' => $k], $refs);
        }
        if ($info = $sale->informacoes()) {
            $body['informacoes_adicionais_contribuinte'] = $info;
        }
        // Grupo da reforma tributária (CBS/IBS), só quando a calculadora da Receita calculou.
        if ($tot = $sale->ibsCbs['totals'] ?? null) {
            $body += [
                'ibs_cbs_base_calculo' => $tot['base'],
                'cbs_valor_total' => $tot['cbs'],
                'ibs_uf_valor_total' => $tot['ibs_uf'],
                'ibs_valor_total' => $tot['ibs'],
            ];
        }

        return $body + $this->destinatario($sale, $model);
    }

    /**
     * Destinatário, em campos da raiz. Na NFC-e ele é opcional; na NF-e a SEFAZ
     * exige nome e endereço, então o que falta é dito campo por campo.
     */
    private function destinatario(FiscalSale $sale, string $model): array
    {
        $a = $sale->customer;
        $doc = $sale->document ? [($sale->isCompany() ? 'cnpj_destinatario' : 'cpf_destinatario') => $sale->document] : [];
        if ($model !== 'nfe') {
            return $doc + array_filter([
                'nome_destinatario' => $sale->name ? mb_substr($sale->name, 0, 60) : null,
            ], fn ($v) => $v !== null);
        }

        $faltando = [];
        if (! $sale->document) {
            $faltando[] = 'CPF ou CNPJ';
        }
        if (! trim((string) $sale->name)) {
            $faltando[] = 'nome ou razão social';
        }
        foreach (['logradouro' => 'endereço', 'numero' => 'número', 'bairro' => 'bairro', 'municipio' => 'cidade', 'uf' => 'UF', 'cep' => 'CEP'] as $key => $label) {
            if (trim((string) ($a[$key] ?? '')) === '') {
                $faltando[] = $label;
            }
        }
        if ($faltando) {
            $this->misconfigured('a NF-e exige o destinatário completo. Falta: '.implode(', ', $faltando).'.');
        }

        return $doc + array_filter([
            'nome_destinatario' => mb_substr((string) $sale->name, 0, 60),
            'inscricao_estadual_destinatario' => $a['ie'] ?? null,
            'indicador_inscricao_estadual_destinatario' => ! empty($a['ie']) ? '1' : '9',
            'logradouro_destinatario' => mb_substr((string) $a['logradouro'], 0, 60),
            'numero_destinatario' => (string) $a['numero'],
            'complemento_destinatario' => $a['complemento'] ?? null,
            'bairro_destinatario' => mb_substr((string) $a['bairro'], 0, 60),
            'municipio_destinatario' => mb_substr((string) $a['municipio'], 0, 60),
            'uf_destinatario' => mb_strtoupper(mb_substr((string) $a['uf'], 0, 2)),
            'cep_destinatario' => FiscalCodes::digits((string) $a['cep']),
            'pais_destinatario' => 'Brasil',
            'telefone_destinatario' => $a['telefone'] ?? null,
            'email_destinatario' => $a['email'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');
    }

    /** Resposta da Focus NFe no formato normalizado do sistema. */
    private function read(Response $res, object $c, string $model, string $ref): array
    {
        $j = $res->json() ?: [];
        $host = $this->base($c);

        return array_filter([
            'provider' => 'focus_nfe',
            'modelo' => $model,
            'ambiente' => $c->ambiente,
            'ref' => $ref,
            'status' => $j['status'] ?? ($res->successful() ? 'processando_autorizacao' : 'erro'),
            'status_sefaz' => $j['status_sefaz'] ?? null,
            'mensagem' => $j['mensagem_sefaz'] ?? $j['mensagem'] ?? (! $res->successful() ? 'HTTP '.$res->status() : null),
            'erros' => $j['erros'] ?? null,
            'chave' => $j['chave_nfe'] ?? null,
            'numero' => $j['numero'] ?? null,
            'serie' => $j['serie'] ?? null,
            'danfe_url' => ! empty($j['caminho_danfe']) ? $host.$j['caminho_danfe'] : null,
            'xml_url' => ! empty($j['caminho_xml_nota_fiscal']) ? $host.$j['caminho_xml_nota_fiscal'] : null,
            'qrcode_url' => $j['qrcode_url'] ?? null,
            'consulta_url' => $j['url_consulta_nf'] ?? null,
        ], fn ($v) => $v !== null);
    }
}
