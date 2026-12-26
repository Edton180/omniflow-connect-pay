<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Sefaz;

use App\Services\Fiscal\FiscalCodes;
use App\Services\Fiscal\FiscalSale;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use NFePHP\Common\UFList;
use NFePHP\NFe\Make;

/**
 * Monta o XML da NFC-e e da NF-e (leiaute 4.00 com a reforma tributária) a partir
 * da venda. Só sai o que o sistema sabe calcular com segurança; o resto vira uma
 * mensagem clara para o lojista ajustar o cadastro.
 *
 * - Simples Nacional e MEI (CRT 1 e 4): ICMS por CSOSN 102, 103, 300, 400 ou 500;
 *   PIS e COFINS sem destaque (CST 49).
 * - Lucro Presumido e Real (CRT 3): ICMS por CST 00 (com a alíquota de ICMS da
 *   empresa), 40, 41, 50 ou 60; PIS e COFINS pela alíquota do regime (CST 01).
 * - CBS e IBS: quando a calculadora da Receita calculou (ver FiscalService::ibsCbs).
 */
class SefazXml
{
    /** Pasta dos schemas oficiais usada na validação (leiaute 4.00, NT da reforma tributária). */
    public const SCHEMES = 'PL_010_V1.30';

    private const CSOSN = ['102', '103', '300', '400', '500'];

    private const CST = ['00', '40', '41', '50', '60'];

    /** PIS e COFINS do regime regular (cumulativo no Presumido, não cumulativo no Real). */
    private const PIS_COFINS = ['lucro_presumido' => [0.65, 3.00], 'lucro_real' => [1.65, 7.60]];

    public function build(FiscalSale $sale, string $model, object $number, string $tpEmis): string
    {
        $c = $sale->config;
        $addr = json_decode((string) ($c->endereco ?? ''), true) ?: [];
        $uf = mb_strtoupper(trim((string) ($addr['state'] ?? '')));
        $cMun = FiscalCodes::digits((string) $c->codigo_municipio_ibge);
        if (strlen($cMun) !== 7) {
            $this->fail('informe o código IBGE do município da empresa (7 números).');
        }
        foreach (['razao_social' => 'a razão social', 'inscricao_estadual' => 'a inscrição estadual'] as $col => $what) {
            if (! trim((string) $c->{$col})) {
                $this->fail('informe '.$what.' da empresa.');
            }
        }
        foreach (['street' => 'o endereço', 'number' => 'o número', 'neighborhood' => 'o bairro', 'city' => 'a cidade'] as $k => $what) {
            if (! trim((string) ($addr[$k] ?? ''))) {
                $this->fail('informe '.$what.' da empresa.');
            }
        }
        $crt = $this->crt($c);
        $nfe = $model === 'nfe';
        $prod = (string) $c->ambiente === 'producao';
        $dest = $nfe ? $this->recipient($sale, $uf, $cMun) : null;
        $interstate = $dest && $dest['UF'] !== $uf;

        $mk = new Make(self::SCHEMES);
        $mk->setOnlyAscii(false);
        $mk->setCheckGtin(false);
        $mk->taginfNFe((object) ['Id' => null, 'versao' => '4.00']);
        $mk->tagide((object) [
            'cUF' => UFList::getCodeByUF($uf),
            'cNF' => $number->cnf,
            'natOp' => $sale->natureza($model),
            'mod' => $nfe ? 55 : 65,
            'serie' => (int) $number->serie,
            'nNF' => (int) $number->numero,
            'dhEmi' => null,
            'tpNF' => (int) $sale->tipo(),
            'idDest' => $interstate ? 2 : 1,
            'cMunFG' => $cMun,
            'tpImp' => $nfe ? 1 : 4,
            'tpEmis' => (int) $tpEmis,
            'tpAmb' => $prod ? 1 : 2,
            'finNFe' => (int) $sale->finalidade(),
            'indFinal' => ! $sale->consumidorFinal() || ($nfe && ! empty($dest['IE'])) ? 0 : 1,
            'indPres' => 1,
            'indIntermed' => 0,
            'procEmi' => 0,
            'verProc' => mb_substr('OmniFlow '.config('app.version'), 0, 20),
            'dhCont' => $tpEmis === '9' ? now()->setTimezone('America/Sao_Paulo')->format('Y-m-d\TH:i:sP') : null,
            'xJust' => $tpEmis === '9' ? 'SEFAZ SEM RESPOSTA NO MOMENTO DA VENDA' : null,
        ]);
        foreach ($sale->referencias() as $ref) {
            $mk->tagrefNFe((object) ['refNFe' => $ref]);
        }
        $mk->tagEmit((object) [
            'xNome' => mb_substr((string) $c->razao_social, 0, 60),
            'xFant' => $c->nome_fantasia ? mb_substr((string) $c->nome_fantasia, 0, 60) : null,
            'IE' => mb_strtoupper(trim((string) $c->inscricao_estadual)) === 'ISENTO' ? 'ISENTO' : FiscalCodes::digits((string) $c->inscricao_estadual),
            'CRT' => $crt,
            'CNPJ' => FiscalCodes::digits((string) $c->cnpj),
        ]);
        $mk->tagenderEmit((object) [
            'xLgr' => mb_substr((string) $addr['street'], 0, 60),
            'nro' => mb_substr((string) $addr['number'], 0, 60),
            'xCpl' => ! empty($addr['complement']) ? mb_substr((string) $addr['complement'], 0, 60) : null,
            'xBairro' => mb_substr((string) $addr['neighborhood'], 0, 60),
            'cMun' => $cMun,
            'xMun' => mb_substr((string) $addr['city'], 0, 60),
            'UF' => $uf,
            'CEP' => strlen(FiscalCodes::digits((string) ($addr['zip_code'] ?? ''))) === 8 ? FiscalCodes::digits((string) $addr['zip_code']) : null,
            'cPais' => 1058,
            'xPais' => 'Brasil',
        ]);
        if ($dest) {
            $mk->tagdest((object) array_intersect_key($dest, array_flip(['xNome', 'CNPJ', 'CPF', 'indIEDest', 'IE', 'email'])));
            $mk->tagenderDest((object) array_diff_key($dest, array_flip(['xNome', 'CNPJ', 'CPF', 'indIEDest', 'IE', 'email'])));
        } elseif ($sale->document) {
            $mk->tagdest((object) [
                'xNome' => $sale->name ? mb_substr($sale->name, 0, 60) : null,
                $sale->isCompany() ? 'CNPJ' : 'CPF' => $sale->document,
                'indIEDest' => 9,
            ]);
        }

        foreach ($sale->items as $i) {
            $n = (int) $i['numero'];
            $net = round($i['valor_bruto'] - $i['desconto'], 2);
            $cfop = $i['cfop'];
            if ($interstate && (str_starts_with($cfop, '5') || str_starts_with($cfop, '1'))) {
                $cfop = ($cfop[0] === '5' ? '6' : '2').substr($cfop, 1);
            }
            $mk->tagprod((object) [
                'item' => $n,
                'cProd' => mb_substr($i['codigo'], 0, 60),
                'cEAN' => $i['gtin'] ?: 'SEM GTIN',
                'cBarra' => null,
                'xProd' => $i['descricao'],
                'NCM' => $i['ncm'],
                'CEST' => $i['cest'],
                'CFOP' => $cfop,
                'uCom' => $i['unidade'],
                'qCom' => $i['quantidade'],
                'vUnCom' => $i['valor_unitario'],
                'vProd' => $i['valor_bruto'],
                'cEANTrib' => $i['gtin'] ?: 'SEM GTIN',
                'uTrib' => $i['unidade'],
                'qTrib' => $i['quantidade'],
                'vUnTrib' => $i['valor_unitario'],
                'vDesc' => $i['desconto'] > 0 ? $i['desconto'] : null,
                'indTot' => 1,
            ]);
            $mk->tagimposto((object) ['item' => $n]);
            $this->icms($mk, $c, $crt, $i, $net);
            $this->pisCofins($mk, $c, $crt, $n, $net);
            if ($t = $sale->ibsCbs['items'][$n] ?? null) {
                $ibs = [
                    'item' => $n, 'CST' => $t['cst'], 'cClassTrib' => $t['cclass_trib'], 'vBC' => $t['base'],
                    'gIBSUF_pIBSUF' => $t['nominal']['ibs_uf'], 'gIBSUF_vIBSUF' => $t['ibs_uf'],
                    'gIBSMun_pIBSMun' => $t['nominal']['ibs_mun'], 'gIBSMun_vIBSMun' => $t['ibs_mun'],
                    'gCBS_pCBS' => $t['nominal']['cbs'], 'gCBS_vCBS' => $t['cbs'],
                ];
                $keys = ['ibs_uf' => 'gIBSUF', 'ibs_mun' => 'gIBSMun', 'cbs' => 'gCBS'];
                foreach ($t['reducao'] ?? [] as $k => $r) {
                    if (isset($keys[$k])) {
                        $ibs[$keys[$k].'_pRedAliq'] = $r['percentual'];
                        $ibs[$keys[$k].'_pAliqEfet'] = $r['efetiva'];
                    }
                }
                $mk->tagIBSCBS((object) $ibs);
            }
        }

        $mk->tagtransp((object) ['modFrete' => 9]);
        $paid = array_sum(array_column($sale->payments, 'valor'));
        $change = round($paid - $sale->total, 2);
        $mk->tagpag((object) ['vTroco' => $change > 0 ? $change : null]);
        foreach ($sale->payments as $p) {
            $card = in_array($p['tpag'], ['03', '04'], true);
            $mk->tagdetPag((object) array_filter([
                'indPag' => 0,
                'tPag' => $p['tpag'],
                'xPag' => $p['tpag'] === '99' ? ($p['descricao'] ?: 'Outros') : null,
                'vPag' => $p['valor'],
                'tpIntegra' => $card ? ($p['integrado'] ? 1 : 2) : null,
                'CNPJ' => $card ? $p['credenciadora'] : null,
                'tBand' => $card ? $p['bandeira'] : null,
                'cAut' => $card && $p['autorizacao'] ? mb_substr($p['autorizacao'], 0, 128) : null,
            ], fn ($v) => $v !== null));
        }
        $infCpl = trim(implode(' ', array_filter([
            in_array($crt, [1, 4], true) ? 'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL.' : null,
            $sale->informacoes(),
        ])));
        if ($infCpl !== '') {
            $mk->taginfAdic((object) ['infCpl' => mb_substr($infCpl, 0, 5000)]);
        }
        $tech = config('omniflow.fiscal.responsavel_tecnico', []);
        if (strlen(FiscalCodes::digits((string) ($tech['cnpj'] ?? ''))) === 14) {
            $mk->taginfRespTec((object) [
                'CNPJ' => FiscalCodes::digits((string) $tech['cnpj']),
                'xContato' => (string) ($tech['contato'] ?? ''),
                'email' => (string) ($tech['email'] ?? ''),
                'fone' => FiscalCodes::digits((string) ($tech['fone'] ?? '')),
            ]);
        }

        $xml = $mk->render();
        if ($mk->getErrors()) {
            $this->fail('a nota não pôde ser montada: '.implode(' ', array_slice($mk->getErrors(), 0, 3)));
        }

        return $xml;
    }

    /** Código de regime tributário (CRT) do emitente. */
    public function crt(object $c): int
    {
        return match ((string) $c->regime_tributario) {
            'simples_nacional', 'simples_nacional_regular' => 1,
            'mei' => 4,
            'lucro_presumido', 'lucro_real' => 3,
            default => $this->fail('informe o regime tributário da empresa.'),
        };
    }

    private function icms(Make $mk, object $c, int $crt, array $i, float $net): void
    {
        $code = (string) $i['cst'];
        if (in_array($crt, [1, 4], true)) {
            if (! in_array($code, self::CSOSN, true)) {
                $this->fail('o item "'.$i['descricao'].'" tem CSOSN '.$code.'. Na emissão direta o Simples usa '.implode(', ', self::CSOSN).'.');
            }
            $mk->tagICMSSN((object) ['item' => $i['numero'], 'orig' => $i['origem'], 'CSOSN' => $code]);

            return;
        }
        if (! in_array($code, self::CST, true)) {
            $this->fail('o item "'.$i['descricao'].'" tem CST '.$code.'. No regime normal a emissão direta usa CST '.implode(', ', self::CST).'.');
        }
        $std = ['item' => $i['numero'], 'orig' => $i['origem'], 'CST' => $code];
        if ($code === '00') {
            $rate = (float) ($c->aliquota_icms ?? 0);
            if ($rate <= 0) {
                $this->fail('informe a alíquota de ICMS da empresa para os itens com CST 00.');
            }
            $std += ['modBC' => 3, 'vBC' => $net, 'pICMS' => $rate, 'vICMS' => round($net * $rate / 100, 2)];
        }
        $mk->tagICMS((object) $std);
    }

    private function pisCofins(Make $mk, object $c, int $crt, int $item, float $net): void
    {
        $rates = $crt === 3 ? (self::PIS_COFINS[(string) $c->regime_tributario] ?? null) : null;
        if (! $rates) {
            // Simples Nacional: PIS e COFINS vão no DAS, sem destaque na nota
            $mk->tagPIS((object) ['item' => $item, 'CST' => '49', 'vBC' => 0, 'pPIS' => 0, 'vPIS' => 0]);
            $mk->tagCOFINS((object) ['item' => $item, 'CST' => '49', 'vBC' => 0, 'pCOFINS' => 0, 'vCOFINS' => 0]);

            return;
        }
        [$pis, $cofins] = $rates;
        $mk->tagPIS((object) ['item' => $item, 'CST' => '01', 'vBC' => $net, 'pPIS' => $pis, 'vPIS' => round($net * $pis / 100, 2)]);
        $mk->tagCOFINS((object) ['item' => $item, 'CST' => '01', 'vBC' => $net, 'pCOFINS' => $cofins, 'vCOFINS' => round($net * $cofins / 100, 2)]);
    }

    /** Destinatário completo da NF-e, com o código IBGE da cidade dele. */
    private function recipient(FiscalSale $sale, string $uf, string $cMun): array
    {
        $a = $sale->customer;
        $missing = [];
        if (! $sale->document) {
            $missing[] = 'CPF ou CNPJ';
        }
        if (! trim((string) $sale->name)) {
            $missing[] = 'nome ou razão social';
        }
        foreach (['logradouro' => 'endereço', 'numero' => 'número', 'bairro' => 'bairro', 'municipio' => 'cidade', 'uf' => 'UF', 'cep' => 'CEP'] as $k => $label) {
            if (trim((string) ($a[$k] ?? '')) === '') {
                $missing[] = $label;
            }
        }
        if ($missing) {
            $this->fail('a NF-e exige o destinatário completo. Falta: '.implode(', ', $missing).'.');
        }
        $destUf = mb_strtoupper(mb_substr(trim((string) $a['uf']), 0, 2));
        $ie = FiscalCodes::digits((string) ($a['ie'] ?? ''));

        return array_filter([
            'xNome' => mb_substr((string) $sale->name, 0, 60),
            $sale->isCompany() ? 'CNPJ' : 'CPF' => $sale->document,
            'indIEDest' => $ie !== '' ? 1 : 9,
            'IE' => $ie !== '' ? $ie : null,
            'email' => ! empty($a['email']) ? mb_substr((string) $a['email'], 0, 60) : null,
            'xLgr' => mb_substr((string) $a['logradouro'], 0, 60),
            'nro' => mb_substr((string) $a['numero'], 0, 60),
            'xCpl' => ! empty($a['complemento']) ? mb_substr((string) $a['complemento'], 0, 60) : null,
            'xBairro' => mb_substr((string) $a['bairro'], 0, 60),
            'cMun' => $this->cityCode($a, $destUf, $uf, $cMun, $sale->config),
            'xMun' => mb_substr((string) $a['municipio'], 0, 60),
            'UF' => $destUf,
            'CEP' => FiscalCodes::digits((string) $a['cep']),
            'cPais' => 1058,
            'xPais' => 'Brasil',
            'fone' => ! empty($a['telefone']) ? FiscalCodes::digits((string) $a['telefone']) : null,
        ], fn ($v) => $v !== null && $v !== '');
    }

    /**
     * Código IBGE da cidade do destinatário: o informado, o da loja (mesma cidade)
     * ou o da consulta pública do CEP.
     */
    public function cityCode(array $a, string $destUf, string $uf, string $cMun, object $c): string
    {
        $given = FiscalCodes::digits((string) ($a['codigo_municipio'] ?? ''));
        if (strlen($given) === 7) {
            return $given;
        }
        $city = fn ($v) => mb_strtolower(trim((string) $v));
        $addr = json_decode((string) ($c->endereco ?? ''), true) ?: [];
        if ($destUf === $uf && $city($a['municipio']) === $city($addr['city'] ?? '')) {
            return $cMun;
        }
        $cep = FiscalCodes::digits((string) $a['cep']);
        $found = strlen($cep) === 8 ? (string) Cache::get('ibge-cep:'.$cep, '') : '';
        if (strlen($cep) === 8 && $found === '') {
            try {
                $found = (string) (Http::timeout(8)->acceptJson()->get('https://viacep.com.br/ws/'.$cep.'/json/')->json('ibge') ?? '');
            } catch (\Throwable) {
                $found = '';
            }
            if (strlen($found) === 7) {
                Cache::put('ibge-cep:'.$cep, $found, now()->addDays(30));
            }
        }

        return strlen($found) === 7 ? $found : $this->fail('não foi possível achar o código IBGE da cidade do destinatário pelo CEP '.$cep.'. Confira o CEP.');
    }

    private function fail(string $what): never
    {
        throw new InvalidArgumentException('SEFAZ direto: '.$what.' Ajuste em Configurações › Fiscal ou no cadastro.');
    }
}
