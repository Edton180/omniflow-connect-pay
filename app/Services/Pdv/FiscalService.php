<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;

/**
 * Cupom fiscal eletrônico (NFC-e, modelo 65) da venda do PDV pela API da Focus NFe.
 * O certificado digital A1 e o CSC ficam cadastrados no painel da Focus NFe; aqui vão o
 * token da API (Configurações › Fiscal) e o ambiente (homologação ou produção).
 * A emissão é síncrona: a resposta já diz se a SEFAZ autorizou ou rejeitou.
 */
class FiscalService
{
    public const PROVIDERS = ['focus_nfe'];

    /** Bandeira do cartão → código tBand da NFC-e. 99 é "outros". */
    private const TBAND = [
        'visa' => '01', 'mastercard' => '02', 'master' => '02', 'amex' => '03', 'american express' => '03',
        'sorocred' => '04', 'diners' => '05', 'diners club' => '05', 'elo' => '06', 'hipercard' => '07',
        'hiper' => '07', 'aura' => '08', 'cabal' => '09',
    ];

    /** Situações em que a nota ainda pode ser reenviada (contingência). */
    public const RETRY_STATUSES = ['pendente_comunicacao', 'processando_autorizacao'];

    /** Forma de pagamento do PDV → código tPag da NFC-e. */
    private const TPAG = [
        'cash' => '01', 'credit_card' => '03', 'credit_installments' => '03', 'debit_card' => '04',
        'internal_credit' => '05', 'carne' => '05', 'boleto' => '15', 'pix_gateway' => '17', 'pix_manual' => '17',
        'transfer' => '18',
    ];

    public function config(string $tenantId): object
    {
        $c = DB::table('fiscal_config')->where('tenant_id', $tenantId)->first();
        if (! $c || ! $c->is_active) {
            throw new InvalidArgumentException('Ative a emissão fiscal em Configurações › Fiscal.');
        }
        if (! in_array($c->nfe_provider, self::PROVIDERS, true) || ! $c->nfe_api_key) {
            throw new InvalidArgumentException('Escolha o provedor Focus NFe e informe o token da API em Configurações › Fiscal.');
        }
        if (! $c->cnpj) {
            throw new InvalidArgumentException('Informe o CNPJ da empresa em Configurações › Fiscal.');
        }

        return $c;
    }

    private function base(object $c): string
    {
        return $c->ambiente === 'producao' ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br';
    }

    private function http(object $c)
    {
        return Http::withBasicAuth((string) $c->nfe_api_key, '')->acceptJson()->timeout(60);
    }

    /** Referência única da nota na Focus NFe (uma por venda). */
    private function ref(object $order): string
    {
        return 'of-'.$order->id;
    }

    /** Emite a NFC-e da venda. CPF/CNPJ do consumidor é opcional. */
    public function issue(string $orderId, ?string $document = null): array
    {
        $order = DB::table('service_orders')->where('id', $orderId)->first();
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        if ($order->status === 'cancelled') {
            throw new InvalidArgumentException('Venda cancelada não pode ter nota emitida.');
        }
        $current = json_decode((string) $order->fiscal_data, true) ?: [];
        if (($current['status'] ?? null) === 'autorizado') {
            return $current;
        }
        $c = $this->config($order->tenant_id);
        $body = $this->payload($order, $c, $document);
        try {
            $res = $this->http($c)->post($this->base($c).'/v2/nfce?ref='.urlencode($this->ref($order)), $body);
        } catch (ConnectionException $e) {
            // Contingência: a venda já está fechada e não pode travar porque a SEFAZ (ou a
            // internet) caiu. A nota fica pendente e o fiscal:retry reenvia sozinho.
            return $this->pending($order, $c, $document, 'Sem comunicação com a SEFAZ. A nota fica pendente e o sistema tenta de novo sozinho.');
        }

        return $this->store($order, $c, $res, $document);
    }

    /** Consulta a nota na Focus NFe e atualiza a venda. */
    public function refresh(string $orderId): array
    {
        $order = DB::table('service_orders')->where('id', $orderId)->first();
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        $c = $this->config($order->tenant_id);
        try {
            $res = $this->http($c)->get($this->base($c).'/v2/nfce/'.urlencode($this->ref($order)));
        } catch (ConnectionException) {
            return $this->pending($order, $c, null, 'Sem comunicação com a SEFAZ. A consulta será repetida sozinha.');
        }

        return $this->store($order, $c, $res, null);
    }

    /** Cancela a NFC-e autorizada (a SEFAZ aceita até 30 minutos após a emissão). */
    public function cancel(string $orderId, string $reason): array
    {
        $order = DB::table('service_orders')->where('id', $orderId)->first();
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        $reason = trim($reason);
        if (mb_strlen($reason) < 15 || mb_strlen($reason) > 255) {
            throw new InvalidArgumentException('A justificativa do cancelamento precisa ter entre 15 e 255 caracteres.');
        }
        $c = $this->config($order->tenant_id);
        $res = $this->http($c)->send('DELETE', $this->base($c).'/v2/nfce/'.urlencode($this->ref($order)), ['json' => ['justificativa' => $reason]]);

        return $this->store($order, $c, $res, null);
    }

    public function payload(object $order, object $c, ?string $document): array
    {
        $items = DB::table('service_order_items as i')
            ->leftJoin('products as p', 'p.id', '=', 'i.product_id')
            ->where('i.service_order_id', $order->id)
            ->get(['i.*', 'p.ncm', 'p.cfop', 'p.cst', 'p.origin', 'p.sku', 'p.internal_code', 'p.gtin', 'p.barcode']);
        if ($items->isEmpty()) {
            throw new InvalidArgumentException('A venda não tem itens.');
        }
        // Base do rateio: valor de cada item já sem o desconto dado no próprio item
        $gross = (float) $items->sum(fn ($i) => round((float) $i->quantity * (float) $i->unit_price - (float) ($i->discount ?? 0), 2));
        $discount = (float) $order->discount_value;
        $left = round($discount, 2);
        $out = [];
        foreach ($items->values() as $n => $i) {
            $value = round((float) $i->quantity * (float) $i->unit_price, 2);
            $itemDiscount = round((float) ($i->discount ?? 0), 2);
            $net = round($value - $itemDiscount, 2);
            // Rateia o desconto da venda entre os itens (o último leva o arredondamento)
            $share = $n === $items->count() - 1 ? $left : ($gross > 0 ? round($discount * $net / $gross, 2) : 0);
            $left = round($left - $share, 2);
            $share = round($share + $itemDiscount, 2);
            $ncm = preg_replace('/\D/', '', (string) $i->ncm);
            if (strlen($ncm) !== 8) {
                throw new InvalidArgumentException('O item "'.$i->description.'" está sem NCM (8 dígitos). Preencha no cadastro do produto.');
            }
            $gtin = preg_replace('/\D/', '', (string) ($i->gtin ?: $i->barcode));
            $row = [
                'numero_item' => (string) ($n + 1),
                'codigo_produto' => (string) ($i->sku ?: $i->internal_code ?: substr((string) ($i->product_id ?: $i->id), 0, 20)),
                'descricao' => mb_substr((string) $i->description, 0, 120),
                'codigo_ncm' => $ncm,
                'cfop' => preg_replace('/\D/', '', (string) ($i->cfop ?: '5102')),
                'unidade_comercial' => 'UN',
                'quantidade_comercial' => (float) $i->quantity,
                'valor_unitario_comercial' => (float) $i->unit_price,
                'unidade_tributavel' => 'UN',
                'quantidade_tributavel' => (float) $i->quantity,
                'valor_unitario_tributavel' => (float) $i->unit_price,
                'valor_bruto' => $value,
                'icms_origem' => preg_match('/^[0-8]$/', (string) $i->origin) ? (string) $i->origin : (in_array($i->origin, ['imported', 'foreign'], true) ? '1' : '0'),
                'icms_situacao_tributaria' => (string) ($i->cst ?: '102'),
            ];
            if (in_array(strlen($gtin), [8, 12, 13, 14], true)) {
                $row['codigo_barras_comercial'] = $gtin;
                $row['codigo_barras_tributavel'] = $gtin;
            }
            if ($share > 0) {
                $row['valor_desconto'] = $share;
            }
            $out[] = $row;
        }

        $pays = [];
        foreach (json_decode((string) $order->payment_details, true) ?: [] as $p) {
            $pay = ['forma_pagamento' => self::TPAG[$p['method'] ?? ''] ?? '99', 'valor_pagamento' => (float) ($p['received'] ?? $p['amount'] ?? 0)];
            // Cartão: a SEFAZ espera a bandeira, o número de autorização e se a cobrança
            // foi integrada à maquininha (TEF). Ver docs/pdv/tef.md.
            if (in_array($p['method'] ?? '', PdvService::CARD_METHODS, true)) {
                $pay['tipo_integracao'] = ! empty($p['tef_transaction_id']) ? '1' : '2';
                if (! empty($p['tef_brand'])) {
                    $pay['bandeira_operadora'] = self::TBAND[mb_strtolower(trim((string) $p['tef_brand']))] ?? '99';
                }
                if (! empty($p['tef_authorization'])) {
                    $pay['numero_autorizacao'] = mb_substr((string) $p['tef_authorization'], 0, 20);
                }
                $acquirerCnpj = preg_replace('/\D/', '', (string) ($p['tef_acquirer_cnpj'] ?? ''));
                if (strlen($acquirerCnpj) === 14) {
                    $pay['cnpj_credenciadora'] = $acquirerCnpj;
                }
            }
            $pays[] = $pay;
        }
        if (! $pays) {
            $pays[] = ['forma_pagamento' => '01', 'valor_pagamento' => (float) $order->total_value];
        }

        $body = [
            'cnpj_emitente' => preg_replace('/\D/', '', (string) $c->cnpj),
            'data_emissao' => now()->setTimezone('America/Sao_Paulo')->format('Y-m-d\TH:i:sP'),
            'natureza_operacao' => 'VENDA AO CONSUMIDOR',
            'presenca_comprador' => '1',
            'modalidade_frete' => '9',
            'local_destino' => '1',
            'indicador_inscricao_estadual_destinatario' => '9',
            'items' => $out,
            'formas_pagamento' => $pays,
        ];
        $doc = preg_replace('/\D/', '', (string) $document);
        if (strlen($doc) === 11) {
            $body['cpf_destinatario'] = $doc;
        } elseif (strlen($doc) === 14) {
            $body['cnpj_destinatario'] = $doc;
        }
        if ($order->contact_id && (isset($body['cpf_destinatario']) || isset($body['cnpj_destinatario']))) {
            $name = DB::table('contacts')->where('id', $order->contact_id)->value('name');
            if ($name) {
                $body['nome_destinatario'] = mb_substr($name, 0, 60);
            }
        }

        return $body;
    }

    /** Marca a nota como pendente de comunicação, sem travar a venda. */
    private function pending(object $order, object $c, ?string $document, string $message): array
    {
        $previous = json_decode((string) $order->fiscal_data, true) ?: [];
        $data = array_replace($previous, array_filter([
            'provider' => 'focus_nfe',
            'ambiente' => $c->ambiente,
            'ref' => $this->ref($order),
            'status' => 'pendente_comunicacao',
            'mensagem' => $message,
            'tentativas' => (int) ($previous['tentativas'] ?? 0) + 1,
            'documento' => $document ? preg_replace('/\D/', '', $document) : ($previous['documento'] ?? null),
            'atualizado_em' => now()->utc()->toIso8601String(),
        ], fn ($v) => $v !== null));
        DB::table('service_orders')->where('id', $order->id)->update([
            'fiscal_data' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'receipt_type' => 'nfce',
        ]);

        return $data;
    }

    /**
     * Reenvia as notas pendentes (comando fiscal:retry). A nota que já foi enviada é
     * consultada, e a que não saiu é emitida de novo. Devolve o que aconteceu.
     */
    public function retryPending(int $limit = 50, ?string $tenantId = null): array
    {
        $rows = DB::table('service_orders')->where('receipt_type', 'nfce')
            ->when($tenantId, fn ($q) => $q->where('tenant_id', $tenantId))
            ->where('status', '!=', 'cancelled')
            ->whereNotNull('fiscal_data')
            ->orderBy('created_at')->limit(max(1, $limit) * 4)->get(['id', 'tenant_id', 'fiscal_data']);
        $out = ['tentadas' => 0, 'autorizadas' => 0, 'pendentes' => 0, 'erros' => 0];
        foreach ($rows as $row) {
            $fiscal = json_decode((string) $row->fiscal_data, true) ?: [];
            if (! in_array($fiscal['status'] ?? '', self::RETRY_STATUSES, true)) {
                continue;
            }
            if ($out['tentadas'] >= $limit) {
                break;
            }
            $out['tentadas']++;
            try {
                $result = ($fiscal['status'] ?? '') === 'processando_autorizacao'
                    ? $this->refresh((string) $row->id)
                    : $this->issue((string) $row->id, $fiscal['documento'] ?? null);
                $status = $result['status'] ?? '';
                if ($status === 'autorizado') {
                    $out['autorizadas']++;
                } elseif (in_array($status, self::RETRY_STATUSES, true)) {
                    $out['pendentes']++;
                } else {
                    $out['erros']++;
                }
            } catch (ConnectionException) {
                $out['pendentes']++;
            } catch (InvalidArgumentException) {
                $out['erros']++;
            }
        }

        return $out;
    }

    private function store(object $order, object $c, Response $res, ?string $document): array
    {
        $j = $res->json() ?: [];
        $host = $this->base($c);
        $data = array_filter([
            'provider' => 'focus_nfe',
            'ambiente' => $c->ambiente,
            'ref' => $this->ref($order),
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
            'documento' => $document ? preg_replace('/\D/', '', $document) : null,
            'atualizado_em' => now()->utc()->toIso8601String(),
        ], fn ($v) => $v !== null);
        $previous = json_decode((string) $order->fiscal_data, true) ?: [];
        $data = array_replace($previous, $data);
        DB::table('service_orders')->where('id', $order->id)->update([
            'fiscal_data' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'receipt_type' => 'nfce',
        ]);

        return $data;
    }
}
