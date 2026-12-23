<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Rtc;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * Estimativa de CBS e IBS (reforma tributária do consumo) de uma venda ou de um
 * orçamento, feita pela calculadora oficial da Receita Federal.
 *
 * Na tela é uma estimativa para o lojista e o cliente; na nota da Focus NFe os
 * mesmos valores vão no grupo de CBS/IBS (FiscalService::ibsCbs). Nada aqui
 * trava a venda: sem calculadora, sem regime ou sem classificação, a resposta só
 * explica o que falta.
 */
class TaxEstimator
{
    /** Regimes em que a CBS e o IBS vão dentro do DAS: a calculadora do regime regular não se aplica. */
    public const SIMPLES = ['simples_nacional', 'mei'];

    public const REGIMES = ['simples_nacional', 'simples_nacional_regular', 'lucro_presumido', 'lucro_real', 'mei'];

    public function __construct(private readonly RtcClient $rtc) {}

    /**
     * Classificações tributárias de CBS/IBS (cClassTrib) vigentes, com filtro
     * por código ou texto. A lista oficial é pequena (menos de 200) e fica em
     * cache por 12 horas.
     *
     * @return list<array<string, mixed>>
     */
    public function classifications(string $search = '', int $limit = 50, ?string $date = null): array
    {
        $date = $this->date($date);
        $all = Cache::remember("rtc:cclass:$date", 43200, function () use ($date) {
            return array_values(array_map(fn (array $c) => [
                'codigo' => (string) ($c['codigo'] ?? ''),
                'cst' => substr((string) ($c['codigo'] ?? ''), 0, 3),
                'descricao' => (string) ($c['descricao'] ?? ''),
                'tratamento' => (string) ($c['descricaoTratamentoTributario'] ?? ''),
                'tipo_aliquota' => (string) ($c['tipoAliquota'] ?? ''),
                'nomenclatura' => (string) ($c['nomenclatura'] ?? ''),
                'reducao_cbs' => (float) ($c['percentualReducaoCbs'] ?? 0),
                'reducao_ibs' => (float) ($c['percentualReducaoIbsUf'] ?? 0),
            ], array_filter($this->rtc->get('/calculadora/dados-abertos/classificacoes-tributarias/cbs-ibs', ['data' => $date]), 'is_array')));
        });

        return $this->filter($all, $search, $limit);
    }

    /**
     * Códigos NBS (serviços) vigentes, com filtro por código ou texto.
     *
     * @return list<array{codigo:string, descricao:string}>
     */
    public function nbs(string $search = '', int $limit = 50, ?string $date = null): array
    {
        $date = $this->date($date);
        $all = Cache::remember("rtc:nbs:$date", 43200, fn () => array_values(array_map(fn (array $n) => [
            'codigo' => (string) ($n['codigo'] ?? ''),
            'descricao' => (string) ($n['descricao'] ?? ''),
        ], array_filter($this->rtc->get('/calculadora/dados-abertos/nbs/lista', ['data' => $date]), 'is_array'))));

        return $this->filter($all, $search, $limit);
    }

    /** Estimativa de uma venda ou orçamento já salvo. */
    public function forOrder(string $orderId): array
    {
        $order = DB::table('service_orders')->where('id', $orderId)->first(['tenant_id', 'discount_value']);
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        $items = DB::table('service_order_items')->where('service_order_id', $orderId)->orderBy('created_at')
            ->get(['product_id', 'description', 'quantity', 'unit_price', 'total'])
            ->map(fn ($i) => [
                'product_id' => $i->product_id,
                'description' => $i->description,
                'quantity' => (float) $i->quantity,
                'unit_price' => (float) $i->unit_price,
                'total' => $i->total !== null ? (float) $i->total : null,
            ])->all();

        return $this->estimate((string) $order->tenant_id, $items, (float) ($order->discount_value ?? 0));
    }

    /**
     * @param  list<array{product_id?:?string, description?:?string, quantity?:float|int|string, unit_price?:float|int|string, discount?:float|int|string, total?:float|int|string|null}>  $items
     */
    public function estimate(string $tenantId, array $items, float $orderDiscount = 0, ?string $date = null): array
    {
        $config = DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNull('store_id')->first();
        $regime = $config->regime_tributario ?? null;
        $when = $date ? CarbonImmutable::parse($date, 'America/Sao_Paulo') : CarbonImmutable::now('America/Sao_Paulo');
        $base = [
            'applies' => true, 'ready' => false, 'reason' => null, 'warnings' => [], 'simulated' => false,
            'regime' => $regime, 'year' => (int) $when->year, 'items' => [],
            'totals' => ['base' => 0.0, 'cbs' => 0.0, 'ibs' => 0.0, 'ibs_uf' => 0.0, 'ibs_mun' => 0.0, 'total' => 0.0],
        ];

        if (in_array($regime, self::SIMPLES, true)) {
            return ['applies' => false, 'reason' => 'Empresa do Simples Nacional: a CBS e o IBS são pagos dentro do DAS, então esta estimativa do regime regular não se aplica.'] + $base;
        }
        if (! $this->rtc->status()['available']) {
            return ['reason' => $this->rtc->status()['message']] + $base;
        }
        $municipio = preg_replace('/\D+/', '', (string) ($config->codigo_municipio_ibge ?? '')) ?? '';
        $uf = strtoupper(trim((string) (json_decode((string) ($config->endereco ?? '{}'), true)['state'] ?? '')));
        if (strlen($municipio) !== 7 || strlen($uf) !== 2) {
            return ['reason' => 'Informe o estado (UF) e o código IBGE do município da empresa em Configurações › Fiscal.'] + $base;
        }
        $nominal = null;
        if ($when->year >= 2027) {
            if ($config->aliquota_cbs === null || $config->aliquota_ibs_uf === null || $config->aliquota_ibs_mun === null) {
                return ['reason' => 'A partir de 2027 a calculadora precisa das alíquotas de CBS, IBS estadual e IBS municipal. Informe-as em Configurações › Fiscal.'] + $base;
            }
            $nominal = ['cbs' => (float) $config->aliquota_cbs, 'ibsEstadual' => (float) $config->aliquota_ibs_uf, 'ibsMunicipal' => (float) $config->aliquota_ibs_mun];
        }
        if ($regime === null || $regime === '') {
            $base['warnings'][] = 'O regime tributário da empresa não foi informado em Configurações › Fiscal. A estimativa considera o regime regular.';
        }

        $lines = $this->lines($tenantId, $items, $orderDiscount, (string) ($config->cclass_trib_padrao ?? ''));
        $send = [];
        foreach ($lines as $n => $line) {
            if ($line['status'] !== 'pendente') {
                continue;
            }
            $item = ['numero' => $n, 'cst' => $line['cst'], 'cClassTrib' => $line['cclass_trib'], 'baseCalculo' => round($line['base'], 2)];
            if ($line['nbs'] !== '') {
                $item['nbs'] = $line['nbs'];
            } else {
                $item['ncm'] = $line['ncm'];
                $item['quantidade'] = $line['quantity'];
                $item['unidade'] = $line['unit'];
            }
            if ($nominal) {
                $item['aliquotasNominais'] = $nominal;
            }
            $send[] = $item;
        }

        if ($send) {
            $res = $this->rtc->post('/calculadora/observabilidade/regime-geral', [
                'id' => substr(bin2hex(random_bytes(16)), 0, 32),
                'versao' => '1.0.0',
                'dhFatoGerador' => $when->format('Y-m-d\TH:i:sP'),
                'municipio' => (int) $municipio,
                'uf' => $uf,
                'itens' => $send,
            ]);
            foreach ((array) ($res['objetos'] ?? []) as $obj) {
                $n = (int) ($obj['nObj'] ?? 0);
                if (! isset($lines[$n])) {
                    continue;
                }
                $state = (string) ($obj['estadoItem'] ?? '');
                if (in_array($state, ['CALCULADO', 'CALCULO_SIMULADO'], true)) {
                    $g = $obj['tribCalc']['IBSCBS']['gIBSCBS'] ?? [];
                    $lines[$n]['status'] = 'calculado';
                    $lines[$n]['cbs'] = (float) ($g['gCBS']['vCBS'] ?? 0);
                    $lines[$n]['ibs_uf'] = (float) ($g['gIBSUF']['vIBSUF'] ?? 0);
                    $lines[$n]['ibs_mun'] = (float) ($g['gIBSMun']['vIBSMun'] ?? 0);
                    $lines[$n]['ibs'] = (float) ($g['vIBS'] ?? ($lines[$n]['ibs_uf'] + $lines[$n]['ibs_mun']));
                    $lines[$n]['aliquota_cbs'] = (float) ($g['gCBS']['gRed']['pAliqEfet'] ?? $g['gCBS']['pCBS'] ?? 0);
                    $lines[$n]['aliquota_ibs_uf'] = (float) ($g['gIBSUF']['gRed']['pAliqEfet'] ?? $g['gIBSUF']['pIBSUF'] ?? 0);
                    $lines[$n]['aliquota_ibs_mun'] = (float) ($g['gIBSMun']['gRed']['pAliqEfet'] ?? $g['gIBSMun']['pIBSMun'] ?? 0);
                    $lines[$n]['aliquota_ibs'] = $lines[$n]['aliquota_ibs_uf'] + $lines[$n]['aliquota_ibs_mun'];
                    // Para a nota: alíquota cheia e, quando há redução (CST 200), o percentual e a alíquota efetiva
                    foreach (['cbs' => ['gCBS', 'pCBS'], 'ibs_uf' => ['gIBSUF', 'pIBSUF'], 'ibs_mun' => ['gIBSMun', 'pIBSMun']] as $k => [$grp, $tag]) {
                        $lines[$n]['nominal'][$k] = (float) ($g[$grp][$tag] ?? 0);
                        if (isset($g[$grp]['gRed'])) {
                            $lines[$n]['reducao'][$k] = ['percentual' => (float) ($g[$grp]['gRed']['pRedAliq'] ?? 0), 'efetiva' => (float) ($g[$grp]['gRed']['pAliqEfet'] ?? 0)];
                        }
                    }
                    if ($state === 'CALCULO_SIMULADO') {
                        $base['simulated'] = true;
                    }
                } else {
                    $lines[$n]['status'] = 'erro';
                    $lines[$n]['message'] = implode(' ', array_map(fn ($e) => (string) ($e['detail'] ?? $e['title'] ?? ''), (array) ($obj['erros'] ?? []))) ?: 'A calculadora não conseguiu calcular este item.';
                }
            }
        }

        foreach ($lines as $line) {
            if ($line['status'] === 'calculado') {
                $base['totals']['base'] += $line['base'];
                $base['totals']['cbs'] += $line['cbs'];
                $base['totals']['ibs'] += $line['ibs'];
                $base['totals']['ibs_uf'] += $line['ibs_uf'];
                $base['totals']['ibs_mun'] += $line['ibs_mun'];
            }
        }
        $base['totals'] = array_map(fn ($v) => round($v, 2), $base['totals']);
        $base['totals']['total'] = round($base['totals']['cbs'] + $base['totals']['ibs'], 2);
        $base['items'] = array_values(array_map(fn ($l) => array_diff_key($l, ['unit' => 1, 'quantity' => 1]), $lines));
        $base['ready'] = true;
        $base['version'] = $this->rtc->status()['version'];
        if ($missing = count(array_filter($lines, fn ($l) => $l['status'] === 'sem_classificacao'))) {
            $base['warnings'][] = $missing === 1
                ? '1 item está sem classificação tributária de CBS/IBS no cadastro do produto e ficou fora da conta.'
                : "$missing itens estão sem classificação tributária de CBS/IBS no cadastro do produto e ficaram fora da conta.";
        }

        return $base;
    }

    /**
     * Itens da venda com o que vem do cadastro do produto e a base de cálculo
     * (valor do item menos o desconto dele e a parte do desconto geral).
     *
     * @return array<int, array<string, mixed>>
     */
    private function lines(string $tenantId, array $items, float $orderDiscount, string $defaultClass): array
    {
        $ids = array_values(array_filter(array_map(fn ($i) => (string) ($i['product_id'] ?? ''), $items)));
        $products = $ids ? DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', $ids)
            ->get(['id', 'ncm', 'nbs', 'cclass_trib', 'product_type', 'unit'])->keyBy('id') : collect();

        $gross = [];
        foreach ($items as $k => $i) {
            $total = isset($i['total']) && $i['total'] !== null && $i['total'] !== ''
                ? (float) $i['total']
                : (float) ($i['quantity'] ?? 0) * (float) ($i['unit_price'] ?? 0) - (float) ($i['discount'] ?? 0);
            $gross[$k] = max(0.0, $total);
        }
        $sum = array_sum($gross);
        $factor = $sum > 0 ? max(0.0, ($sum - max(0.0, $orderDiscount)) / $sum) : 0.0;

        $lines = [];
        $n = 0;
        foreach ($items as $k => $i) {
            $n++;
            $p = $products->get((string) ($i['product_id'] ?? ''));
            $class = preg_replace('/\D+/', '', (string) ($p->cclass_trib ?? '')) ?: preg_replace('/\D+/', '', $defaultClass);
            $isService = ($p->product_type ?? 'product') === 'service';
            $nbs = $isService ? (preg_replace('/\D+/', '', (string) ($p->nbs ?? '')) ?? '') : '';
            $ncm = preg_replace('/\D+/', '', (string) ($p->ncm ?? '')) ?? '';
            $line = [
                'numero' => $n,
                'description' => (string) ($i['description'] ?? ''),
                'product_id' => $p->id ?? null,
                'cclass_trib' => $class,
                'cst' => substr((string) $class, 0, 3),
                'ncm' => $ncm,
                'nbs' => $nbs,
                'quantity' => (float) ($i['quantity'] ?? 1),
                'unit' => strtoupper((string) ($p->unit ?? 'UN')) ?: 'UN',
                'base' => round($gross[$k] * $factor, 2),
                'cbs' => 0.0, 'ibs' => 0.0, 'ibs_uf' => 0.0, 'ibs_mun' => 0.0,
                'aliquota_cbs' => null, 'aliquota_ibs' => null, 'aliquota_ibs_uf' => null, 'aliquota_ibs_mun' => null,
                'status' => 'pendente', 'message' => null,
            ];
            if (strlen((string) $class) !== 6) {
                $line['status'] = 'sem_classificacao';
                $line['message'] = 'Produto sem classificação tributária de CBS/IBS.';
            } elseif ($line['base'] <= 0) {
                $line['status'] = 'calculado';
            } elseif ($isService && $nbs === '') {
                $line['status'] = 'erro';
                $line['message'] = 'Serviço sem código NBS no cadastro.';
            } elseif (! $isService && $ncm === '') {
                $line['status'] = 'erro';
                $line['message'] = 'Produto sem NCM no cadastro.';
            }
            $lines[$n] = $line;
        }

        return $lines;
    }

    /** @param list<array<string, mixed>> $all */
    private function filter(array $all, string $search, int $limit): array
    {
        // Sem acento e sem maiúscula: "saude" encontra "Saúde".
        $norm = fn (string $v) => mb_strtolower(Str::ascii($v));
        $q = $norm(trim($search));
        $digits = preg_replace('/\D+/', '', $q) ?? '';
        if ($q !== '') {
            $all = array_values(array_filter($all, fn ($r) => ($digits !== '' && str_starts_with((string) $r['codigo'], $digits))
                || str_contains($norm((string) $r['descricao'].' '.($r['tratamento'] ?? '')), $q)));
        }

        return array_slice($all, 0, max(1, min($limit, 200)));
    }

    private function date(?string $date): string
    {
        return ($date ? CarbonImmutable::parse($date) : CarbonImmutable::now('America/Sao_Paulo'))->toDateString();
    }
}
