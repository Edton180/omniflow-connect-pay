<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Focus NFe: NFC-e (modelo 65) pela API v2, com autenticação básica no token.
 * O certificado A1 e o CSC ficam no painel da Focus NFe.
 *
 * Documentação: https://doc.focusnfe.com.br/reference/introducao
 *
 * A emissão pode voltar já autorizada (síncrona) ou em processamento, e a
 * consulta resolve o resto. Contingência offline não é oferecida pela API: se a
 * SEFAZ cair, a nota fica pendente e o sistema reenvia.
 */
final class FocusNfeDriver extends FiscalDriver
{
    public string $label = 'Focus NFe';

    public array $models = ['nfce'];

    public bool $offlineContingency = false;

    public array $fields = [
        ['key' => 'nfe_api_key', 'label' => 'Token da API', 'type' => 'password', 'required' => true,
            'help' => 'Painel da Focus NFe › Empresas › Token. Use o token do mesmo ambiente escolhido acima.'],
    ];

    public function issue(FiscalSale $sale, string $model): array
    {
        $this->supports($model);
        $c = $sale->config;
        $res = $this->api($c)->post($this->base($c).'/v2/nfce?ref='.urlencode($this->ref($sale->order, $model)), $this->payload($sale));

        return $this->read($res, $c, $model, $this->ref($sale->order, $model));
    }

    public function refresh(object $order, object $config, array $fiscal): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, $model));
        $res = $this->api($config)->get($this->base($config).'/v2/nfce/'.urlencode($ref));

        return $this->read($res, $config, $model, $ref);
    }

    public function cancel(object $order, object $config, array $fiscal, string $reason): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $ref = (string) ($fiscal['ref'] ?? $this->ref($order, $model));
        $res = $this->api($config)->send('DELETE', $this->base($config).'/v2/nfce/'.urlencode($ref), [
            'json' => ['justificativa' => $reason],
        ]);

        return $this->read($res, $config, $model, $ref);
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

    public function base(object $c): string
    {
        return $c->ambiente === 'producao' ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br';
    }

    private function api(object $c)
    {
        return Http::withBasicAuth((string) $c->nfe_api_key, '')->acceptJson()->timeout(60);
    }

    /** Corpo da NFC-e no formato da Focus NFe. */
    public function payload(FiscalSale $sale): array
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
            'natureza_operacao' => 'VENDA AO CONSUMIDOR',
            'presenca_comprador' => '1',
            'modalidade_frete' => '9',
            'local_destino' => '1',
            'indicador_inscricao_estadual_destinatario' => '9',
            'items' => $items,
            'formas_pagamento' => $pays,
        ];
        if ($sale->document) {
            $body[$sale->isCompany() ? 'cnpj_destinatario' : 'cpf_destinatario'] = $sale->document;
            if ($sale->name) {
                $body['nome_destinatario'] = mb_substr($sale->name, 0, 60);
            }
        }

        return $body;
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
