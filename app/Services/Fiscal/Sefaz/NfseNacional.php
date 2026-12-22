<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal\Sefaz;

use App\Services\Fiscal\FiscalCodes;
use App\Services\Fiscal\FiscalSale;
use Carbon\CarbonInterface;
use DOMDocument;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use NFePHP\Common\Certificate;
use NFePHP\Common\Signer;

/**
 * NFS-e pelo emissor nacional (Sefin Nacional), sem provedor e sem prefeitura no meio:
 * o sistema monta a DPS (Declaração de Prestação de Serviço), assina com o certificado
 * A1 da empresa, valida no schema oficial e envia à API REST do governo com o próprio
 * certificado (TLS mútuo). A Sefin devolve a NFS-e com a chave de acesso de 50 números.
 *
 * - Documentos vão em gzip + base64 dentro de JSON ({"dpsXmlGZipB64": ...}).
 * - Cancelamento é um evento (e101101) assinado, em POST /nfse/{chave}/eventos.
 * - O DANFSe oficial vem do ADN (GET /danfse/{chave}).
 * - Resposta perdida: a DPS é consultada pelo Id (GET /dps/{id}) antes de reenviar.
 */
class NfseNacional
{
    public const NS = 'http://www.sped.fazenda.gov.br/nfse';

    /** Leiaute dos schemas guardados em resources/schemas/nfse-nacional. */
    public const SCHEMA = '1.01';

    private const SEFIN = ['producao' => 'https://sefin.nfse.gov.br/SefinNacional', 'homologacao' => 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional'];

    private const ADN = ['producao' => 'https://adn.nfse.gov.br', 'homologacao' => 'https://adn.producaorestrita.nfse.gov.br'];

    public function __construct(private readonly SefazXml $xml) {}

    // ------------------------------------------------------------------ montagem

    /** Id da DPS: "DPS" + município + tipo de inscrição + CNPJ + série + número (45 posições). */
    public function dpsId(object $c, object $number): string
    {
        return 'DPS'.FiscalCodes::digits((string) $c->codigo_municipio_ibge).'2'
            .str_pad(FiscalCodes::digits((string) $c->cnpj), 14, '0', STR_PAD_LEFT)
            .str_pad((string) $number->serie, 5, '0', STR_PAD_LEFT)
            .str_pad((string) $number->numero, 15, '0', STR_PAD_LEFT);
    }

    /** DPS assinada e validada no schema oficial. */
    public function build(FiscalSale $sale, object $number, Certificate $cert): string
    {
        $c = $sale->config;
        $cMun = FiscalCodes::digits((string) $c->codigo_municipio_ibge);
        $cnpj = FiscalCodes::digits((string) $c->cnpj);
        $cTribNac = FiscalCodes::digits((string) ($c->nfse_ctribnac ?? ''));
        if (strlen($cMun) !== 7) {
            $this->fail('informe o código IBGE do município da empresa (7 números).');
        }
        if (strlen($cnpj) !== 14) {
            $this->fail('informe o CNPJ da empresa.');
        }
        if (strlen($cTribNac) !== 6) {
            $this->fail('informe o código de tributação nacional do serviço (6 números, item da lista da LC 116 + subitem + desdobro).');
        }

        $dom = new DOMDocument('1.0', 'UTF-8');
        $root = $dom->appendChild($dom->createElementNS(self::NS, 'DPS'));
        $root->setAttribute('versao', $this->version());
        $inf = $root->appendChild($dom->createElementNS(self::NS, 'infDPS'));
        $inf->setAttribute('Id', $this->dpsId($c, $number));
        $add = function (\DOMElement $parent, string $tag, ?string $value = null) use ($dom): \DOMElement {
            $el = $dom->createElementNS(self::NS, $tag);
            if ($value !== null) {
                $el->appendChild($dom->createTextNode($value));
            }

            return $parent->appendChild($el);
        };

        // Um minuto para trás: a Sefin recusa data de emissão depois da hora dela.
        $now = now()->setTimezone('America/Sao_Paulo')->subMinute();
        $add($inf, 'tpAmb', $this->env($c) === 'producao' ? '1' : '2');
        $add($inf, 'dhEmi', $now->format('Y-m-d\TH:i:sP'));
        $add($inf, 'verAplic', 'OmniFlow-'.mb_substr((string) config('app.version', '1'), 0, 11));
        $add($inf, 'serie', (string) $number->serie);
        $add($inf, 'nDPS', (string) $number->numero);
        $add($inf, 'dCompet', $this->competence($sale, $now));
        $add($inf, 'tpEmit', '1');
        $add($inf, 'cLocEmi', $cMun);

        // Prestador emitente: só CNPJ, inscrição municipal e regime (o resto a Sefin tem no cadastro).
        $prest = $add($inf, 'prest');
        $add($prest, 'CNPJ', $cnpj);
        $im = preg_replace('/\s+/', '', (string) ($c->inscricao_municipal ?? ''));
        if ($im !== '') {
            $add($prest, 'IM', mb_substr($im, 0, 15));
        }
        $reg = $add($prest, 'regTrib');
        [$opSimpNac, $regAp] = $this->simples($c);
        $add($reg, 'opSimpNac', $opSimpNac);
        if ($regAp !== null) {
            $add($reg, 'regApTribSN', $regAp);
        }
        $add($reg, 'regEspTrib', '0');

        $this->taker($sale, $inf, $add, $cMun);

        $serv = $add($inf, 'serv');
        $add($add($serv, 'locPrest'), 'cLocPrestacao', $cMun);
        $cServ = $add($serv, 'cServ');
        $add($cServ, 'cTribNac', $cTribNac);
        $cTribMun = FiscalCodes::digits((string) ($c->nfse_ctribmun ?? ''));
        if (strlen($cTribMun) === 3) {
            $add($cServ, 'cTribMun', $cTribMun);
        }
        $add($cServ, 'xDescServ', $this->description($sale));
        $nbs = $this->nbs($sale);
        if ($nbs) {
            $add($cServ, 'cNBS', $nbs);
        }

        $gross = round(array_sum(array_column($sale->items, 'valor_bruto')), 2);
        $discount = round(array_sum(array_column($sale->items, 'desconto')), 2);
        $valores = $add($inf, 'valores');
        $add($add($valores, 'vServPrest'), 'vServ', $sale->money($gross));
        if ($discount > 0) {
            $add($add($valores, 'vDescCondIncond'), 'vDescIncond', $sale->money($discount));
        }
        $trib = $add($valores, 'trib');
        $mun = $add($trib, 'tribMun');
        $add($mun, 'tribISSQN', '1');
        $add($mun, 'tpRetISSQN', '1');
        $rate = (float) ($c->nfse_aliquota_iss ?? 0);
        if ($rate > 0 && $opSimpNac === '1') {
            // Alíquota só para quem não é do Simples; no Simples a Sefin usa a do município.
            $add($mun, 'pAliq', number_format(min($rate, 5), 2, '.', ''));
        }
        // Valor aproximado dos tributos (Lei 12.741): "não informar" é aceito pelo leiaute.
        $add($add($trib, 'totTrib'), 'indTotTrib', '0');

        return $this->sign($dom->saveXML($dom->documentElement), 'infDPS', 'DPS', 'DPS_v'.self::SCHEMA.'.xsd', $cert);
    }

    /** Pedido de cancelamento (evento e101101), assinado e validado. */
    public function cancelEvent(object $c, string $key, string $reason, Certificate $cert): string
    {
        $dom = new DOMDocument('1.0', 'UTF-8');
        $root = $dom->appendChild($dom->createElementNS(self::NS, 'pedRegEvento'));
        $root->setAttribute('versao', $this->version());
        $inf = $root->appendChild($dom->createElementNS(self::NS, 'infPedReg'));
        $inf->setAttribute('Id', 'PRE'.$key.'101101');
        foreach ([
            'tpAmb' => $this->env($c) === 'producao' ? '1' : '2',
            'verAplic' => 'OmniFlow-'.mb_substr((string) config('app.version', '1'), 0, 11),
            'dhEvento' => now()->setTimezone('America/Sao_Paulo')->subMinute()->format('Y-m-d\TH:i:sP'),
            'CNPJAutor' => FiscalCodes::digits((string) $c->cnpj),
            'chNFSe' => $key,
        ] as $tag => $value) {
            $inf->appendChild($dom->createElementNS(self::NS, $tag, $value));
        }
        $ev = $inf->appendChild($dom->createElementNS(self::NS, 'e101101'));
        $ev->appendChild($dom->createElementNS(self::NS, 'xDesc', 'Cancelamento de NFS-e'));
        $ev->appendChild($dom->createElementNS(self::NS, 'cMotivo', '9'));
        $motivo = $ev->appendChild($dom->createElementNS(self::NS, 'xMotivo'));
        $motivo->appendChild($dom->createTextNode(mb_substr(trim($reason), 0, 255)));

        return $this->sign($dom->saveXML($dom->documentElement), 'infPedReg', 'pedRegEvento', 'pedRegEvento_v'.self::SCHEMA.'.xsd', $cert);
    }

    // -------------------------------------------------------------- transmissão

    /** Envia a DPS. Devolve o código HTTP e o JSON da resposta. */
    public function send(object $c, Certificate $cert, string $dps): array
    {
        return $this->call(fn (PendingRequest $h) => $h->post($this->sefin($c).'/nfse', ['dpsXmlGZipB64' => $this->pack($dps)]), $cert);
    }

    /** NFS-e pela chave: o XML, ou null quando a Sefin não a conhece. */
    public function nfse(object $c, Certificate $cert, string $key): ?string
    {
        [$status, $json] = $this->call(fn (PendingRequest $h) => $h->get($this->sefin($c).'/nfse/'.$key), $cert);

        return $status < 300 && ! empty($json['nfseXmlGZipB64']) ? $this->unpack((string) $json['nfseXmlGZipB64']) : null;
    }

    /** Chave da NFS-e gerada pela DPS, ou null quando a DPS ainda não virou nota. */
    public function keyOfDps(object $c, Certificate $cert, string $dpsId): ?string
    {
        [$status, $json] = $this->call(fn (PendingRequest $h) => $h->get($this->sefin($c).'/dps/'.$dpsId), $cert);
        $key = (string) ($json['chaveAcesso'] ?? '');

        return $status < 300 && preg_match('/^\d{50}$/', $key) ? $key : null;
    }

    /** Registra o evento. Devolve o código HTTP e o JSON da resposta. */
    public function event(object $c, Certificate $cert, string $key, string $signed): array
    {
        return $this->call(fn (PendingRequest $h) => $h->post($this->sefin($c).'/nfse/'.$key.'/eventos', ['pedidoRegistroEventoXmlGZipB64' => $this->pack($signed)]), $cert);
    }

    /** DANFSe oficial em PDF, ou null se o ADN não o entregar agora. */
    public function danfse(object $c, Certificate $cert, string $key): ?string
    {
        try {
            $res = $this->client($cert, 'application/pdf', fn (PendingRequest $h) => $h->get(self::ADN[$this->env($c)].'/danfse/'.$key));
        } catch (ConnectionException) {
            return null;
        }
        $body = $res->body();

        return $res->successful() && str_starts_with($body, '%PDF') ? $body : null;
    }

    /** Mensagens de erro da Sefin numa linha: "E0014: descrição". */
    public function errors(array $json): string
    {
        $list = $json['erros'] ?? $json['erro'] ?? $json['Erros'] ?? [];
        $list = isset($list['Codigo']) || isset($list['codigo']) ? [$list] : (array) $list;
        $out = [];
        foreach ($list as $e) {
            if (is_array($e)) {
                $code = (string) ($e['Codigo'] ?? $e['codigo'] ?? '');
                $text = trim((string) ($e['Descricao'] ?? $e['descricao'] ?? '').' '.(string) ($e['Complemento'] ?? $e['complemento'] ?? ''));
                $out[] = trim($code.($code !== '' ? ': ' : '').$text);
            }
        }

        return implode(' | ', array_filter($out)) ?: (string) ($json['message'] ?? $json['title'] ?? 'a Sefin Nacional recusou sem dizer o motivo.');
    }

    /** Códigos E9999 da resposta. */
    public function codes(array $json): array
    {
        preg_match_all('/E\d{4}/', $this->errors($json), $m);

        return $m[0];
    }

    public function unpack(string $b64): string
    {
        $raw = base64_decode($b64, true) ?: '';

        return (string) (@gzdecode($raw) ?: $raw);
    }

    // -------------------------------------------------------------------- apoio

    private function pack(string $xml): string
    {
        return base64_encode((string) gzencode($xml));
    }

    private function call(callable $send, Certificate $cert): array
    {
        $res = $this->client($cert, 'application/json', $send);

        return [$res->status(), $res->json() ?: []];
    }

    /** Pedido com o certificado da empresa no TLS (a Sefin identifica o emissor por ele). */
    private function client(Certificate $cert, string $accept, callable $send): Response
    {
        $dir = storage_path('app/tmp');
        is_dir($dir) || @mkdir($dir, 0700, true);
        $pem = tempnam($dir, 'nfse');
        $key = tempnam($dir, 'nfse');
        try {
            file_put_contents($pem, (string) $cert);
            file_put_contents($key, (string) $cert->privateKey);
            chmod($pem, 0600);
            chmod($key, 0600);

            return $send(Http::withOptions(['cert' => $pem, 'ssl_key' => $key])
                ->accept($accept)->timeout(60)->connectTimeout(15));
        } finally {
            @unlink($pem);
            @unlink($key);
        }
    }

    private function sefin(object $c): string
    {
        return self::SEFIN[$this->env($c)];
    }

    private function env(object $c): string
    {
        return (string) ($c->ambiente ?? '') === 'producao' ? 'producao' : 'homologacao';
    }

    /** Versão do leiaute enviada (a Sefin pode exigir outra antes de publicarmos o schema novo). */
    private function version(): string
    {
        return (string) config('omniflow.fiscal.nfse_versao', self::SCHEMA);
    }

    /** Competência: o dia do serviço (conclusão da ordem ou data da venda), nunca depois da emissão. */
    private function competence(FiscalSale $sale, CarbonInterface $now): string
    {
        $when = $sale->order->completed_at ?? $sale->order->created_at ?? null;
        $day = $when ? Carbon::parse($when, 'UTC')->setTimezone('America/Sao_Paulo') : $now;

        return ($day->lessThan($now) ? $day : $now)->format('Y-m-d');
    }

    /** Situação no Simples (opSimpNac) e regime de apuração (regApTribSN, só ME/EPP). */
    private function simples(object $c): array
    {
        return match ((string) ($c->regime_tributario ?? '')) {
            'mei' => ['2', null],
            'simples_nacional' => ['3', '1'],
            'simples_nacional_regular' => ['3', '3'],
            default => ['1', null],
        };
    }

    /** Tomador: só quando o caixa informou CPF ou CNPJ. Endereço vai quando está completo. */
    private function taker(FiscalSale $sale, \DOMElement $inf, callable $add, string $cMun): void
    {
        if (! $sale->document) {
            return;
        }
        $a = $sale->customer;
        $name = trim((string) $sale->name);
        if ($sale->isCompany() && $name === '') {
            $this->fail('a NFS-e para empresa precisa da razão social do tomador.');
        }
        $toma = $add($inf, 'toma');
        $add($toma, $sale->isCompany() ? 'CNPJ' : 'CPF', $sale->document);
        $add($toma, 'xNome', mb_substr($name !== '' ? $name : 'CONSUMIDOR', 0, 300));
        $complete = true;
        foreach (['logradouro', 'numero', 'bairro', 'municipio', 'uf', 'cep'] as $k) {
            $complete = $complete && trim((string) ($a[$k] ?? '')) !== '';
        }
        if ($complete && strlen(FiscalCodes::digits((string) $a['cep'])) === 8) {
            $addr = json_decode((string) ($sale->config->endereco ?? ''), true) ?: [];
            $uf = mb_strtoupper(trim((string) ($addr['state'] ?? '')));
            $end = $add($toma, 'end');
            $nac = $add($end, 'endNac');
            $add($nac, 'cMun', $this->xml->cityCode($a, mb_strtoupper(trim((string) $a['uf'])), $uf, $cMun, $sale->config));
            $add($nac, 'CEP', FiscalCodes::digits((string) $a['cep']));
            $add($end, 'xLgr', mb_substr(trim((string) $a['logradouro']), 0, 255));
            $add($end, 'nro', mb_substr(trim((string) $a['numero']), 0, 60));
            if (trim((string) ($a['complemento'] ?? '')) !== '') {
                $add($end, 'xCpl', mb_substr(trim((string) $a['complemento']), 0, 156));
            }
            $add($end, 'xBairro', mb_substr(trim((string) $a['bairro']), 0, 60));
        } elseif ($sale->isCompany()) {
            $this->fail('a NFS-e para empresa precisa do endereço completo do tomador, com CEP.');
        }
        $email = trim((string) ($a['email'] ?? ''));
        if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $add($toma, 'email', mb_substr($email, 0, 80));
        }
    }

    /** O que o tomador lê na nota: os itens da venda, um por linha. */
    private function description(FiscalSale $sale): string
    {
        $lines = [];
        foreach ($sale->items as $i) {
            $qty = rtrim(rtrim(number_format($i['quantidade'], 3, ',', ''), '0'), ',');
            $lines[] = $qty.' x '.$i['descricao'].' - R$ '.number_format($i['valor_bruto'] - $i['desconto'], 2, ',', '.');
        }

        return mb_substr(implode("\n", $lines) ?: 'Prestação de serviço', 0, 2000);
    }

    /** Código NBS do primeiro item que tiver (9 números). */
    private function nbs(FiscalSale $sale): ?string
    {
        foreach ($sale->items as $i) {
            $nbs = FiscalCodes::digits((string) ($i['nbs'] ?? ''));
            if (strlen($nbs) === 9) {
                return $nbs;
            }
        }

        return null;
    }

    /** Assina o grupo de informações (RSA-SHA256, C14N) e confere no schema oficial. */
    private function sign(string $xml, string $tag, string $root, string $schema, Certificate $cert): string
    {
        try {
            $signed = Signer::sign($cert, $xml, $tag, 'Id', OPENSSL_ALGO_SHA256, Signer::CANONICAL, $root);
        } catch (\Throwable $e) {
            $this->fail('não foi possível assinar com o certificado ('.mb_substr($e->getMessage(), 0, 160).').');
        }
        // O schema guardado é o 1.01: a versão enviada pode ser mais nova, a estrutura é a mesma.
        $check = new DOMDocument;
        $check->loadXML(preg_replace('/versao="[^"]*"/', 'versao="'.self::SCHEMA.'"', $signed, 1));
        libxml_use_internal_errors(true);
        libxml_clear_errors();
        $ok = $check->schemaValidate(resource_path('schemas/nfse-nacional/'.self::SCHEMA.'/'.$schema));
        $errors = array_map(fn ($e) => trim($e->message), libxml_get_errors());
        libxml_clear_errors();
        if (! $ok) {
            $this->fail('a NFS-e não passou na validação do leiaute: '.mb_substr(implode(' ', $errors), 0, 400));
        }

        return $signed;
    }

    private function fail(string $what): never
    {
        throw new InvalidArgumentException('NFS-e nacional: '.$what.' Ajuste em Configurações › Fiscal ou no cadastro.');
    }
}
