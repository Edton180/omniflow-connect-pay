<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Fiscal;

use App\Data\Schema;
use App\Services\Fiscal\Sefaz\NfseNacional;
use App\Services\Fiscal\Sefaz\SefazCertificate;
use App\Services\Fiscal\Sefaz\SefazTools;
use App\Services\Fiscal\Sefaz\SefazXml;
use App\Support\MediaStorage;
use DOMDocument;
use DOMXPath;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use NFePHP\Common\Certificate;
use NFePHP\Common\Exception\SoapException;
use NFePHP\Common\Soap\SoapInterface;
use NFePHP\Common\UFList;
use NFePHP\DA\NFe\Danfce;
use NFePHP\DA\NFe\Danfe;
use NFePHP\NFe\Complements;
use NFePHP\NFe\Tools;

/**
 * Emissão direta na SEFAZ, sem provedor no meio: o sistema monta o XML da NFC-e
 * (modelo 65) ou da NF-e (modelo 55), assina com o certificado A1 da empresa e
 * transmite aos web services oficiais e gratuitos da SEFAZ do estado. O DANFE e o
 * DANFCE são gerados aqui, com a logo da nota da empresa.
 *
 * - Numeração: um número por venda e modelo (tabela fiscal_numbers), reaproveitado
 *   quando a nota é reenviada. Se a resposta da SEFAZ se perder, o reenvio da mesma
 *   nota volta como duplicidade e o sistema consulta pela chave.
 * - Contingência offline da NFC-e: se a SEFAZ não responder, a NFC-e sai em
 *   contingência (tpEmis 9) com DANFCE na hora, e o reenvio automático a transmite.
 * - Carta de correção (NF-e) e inutilização de numeração também vão direto à SEFAZ.
 * - NFS-e pelo emissor nacional (Sefin Nacional), com o mesmo certificado: ver NfseNacional.
 */
final class SefazDriver extends FiscalDriver
{
    public string $label = 'SEFAZ direto';

    public array $models = ['nfce', 'nfe', 'nfse'];

    public bool $offlineContingency = true;

    public array $correctionModels = ['nfe'];

    public array $disableModels = ['nfce', 'nfe'];

    /** O certificado e o CSC têm tela própria em Configurações › Fiscal. */
    public array $fields = [];

    /** Situações da nota na SEFAZ (cStat) que valem como autorizada e como denegada. */
    private const AUTHORIZED = ['100', '150', '120'];

    private const DENIED = ['110', '205', '301', '302', '303'];

    /** Para os testes: troca o transporte SOAP por um simulado. */
    public ?SoapInterface $soap = null;

    public function __construct(
        private readonly SefazCertificate $certificates,
        private readonly SefazXml $builder,
        private readonly NfseNacional $nfse,
    ) {}

    // ------------------------------------------------------------------ emissão

    public function issue(FiscalSale $sale, string $model): array
    {
        $this->supports($model);
        if ($model === 'nfse') {
            return $this->issueNfse($sale);
        }
        $c = $sale->config;
        $tools = $this->tools($c, $model);
        $number = $this->reserve($sale->order, $c, $model);

        // Já foi assinada e enviada antes (resposta perdida): consulta antes de mandar de novo.
        if ($number->chave && $number->xml) {
            try {
                $found = $this->byKey($tools, $c, $model, $number, $number->xml);
            } catch (ConnectionException $e) {
                // NF-e fica pendente; a NFC-e segue para o envio, que cai na contingência offline
                if ($model !== 'nfce') {
                    throw $e;
                }
                $found = null;
            }
            if ($found) {
                return $found;
            }
        }

        $signed = $this->sign($tools, $this->builder->build($sale, $model, $number, '1'));
        $this->saveNumber($number, $signed);
        try {
            $response = $tools->sefazEnviaLote([$signed], $this->lote(), 1);
        } catch (SoapException $e) {
            if ($model === 'nfce') {
                return $this->offline($tools, $sale, $number, $e->getMessage());
            }
            throw new ConnectionException('SEFAZ sem resposta: '.$e->getMessage());
        }

        return $this->answer($tools, $c, $model, $number, $signed, $response);
    }

    public function refresh(object $order, object $config, array $fiscal): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $number = $this->number((string) $order->id, $model, (string) $config->ambiente);
        if (! $number || ! $number->xml) {
            return ['provider' => 'sefaz_direto', 'modelo' => $model, 'status' => 'pendente_comunicacao',
                'mensagem' => 'A nota ainda não foi enviada à SEFAZ. O sistema tenta de novo sozinho.'];
        }
        if ($model === 'nfse') {
            return $this->refreshNfse($config, $number, $fiscal);
        }
        $tools = $this->tools($config, $model);
        try {
            if (($fiscal['status'] ?? '') === 'contingencia') {
                // A NFC-e em contingência já foi entregue ao cliente: agora vai para a SEFAZ.
                $response = $tools->sefazEnviaLote([$number->xml], $this->lote(), 1);

                return $this->answer($tools, $config, $model, $number, $number->xml, $response, $fiscal);
            }
            if (! empty($fiscal['recibo']) && ($fiscal['status'] ?? '') === 'processando_autorizacao') {
                $response = $tools->sefazConsultaRecibo((string) $fiscal['recibo']);
                if ($this->value($response, 'retConsReciNFe', 'cStat') === '104') {
                    return $this->answer($tools, $config, $model, $number, $number->xml, $response);
                }
            }
            $found = $this->byKey($tools, $config, $model, $number, $number->xml);
        } catch (SoapException $e) {
            throw new ConnectionException('SEFAZ sem resposta: '.$e->getMessage());
        }

        return $found ?? $this->result($config, $model, $number, [
            'status' => $fiscal['status'] ?? 'erro_autorizacao',
            'mensagem' => 'A SEFAZ ainda não tem nota com esta chave.',
        ]);
    }

    public function cancel(object $order, object $config, array $fiscal, string $reason): array
    {
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $number = $this->number((string) $order->id, $model, (string) $config->ambiente);
        if ($model === 'nfse') {
            return $this->cancelNfse($config, $number, $fiscal, $reason);
        }
        if (! $number?->chave || empty($fiscal['protocolo'])) {
            throw new InvalidArgumentException('Só nota autorizada pela SEFAZ pode ser cancelada.');
        }
        $tools = $this->tools($config, $model);
        try {
            $response = $tools->sefazCancela((string) $number->chave, $reason, (string) $fiscal['protocolo']);
        } catch (SoapException $e) {
            throw new InvalidArgumentException('A SEFAZ não respondeu. Tente cancelar de novo em instantes.');
        }
        $stat = (string) $this->value($response, 'infEvento', 'cStat');
        if (! in_array($stat, ['135', '155'], true)) {
            throw new InvalidArgumentException('A SEFAZ não cancelou a nota: ['.$stat.'] '.$this->value($response, 'infEvento', 'xMotivo'));
        }
        $proc = $number->xml && str_contains($number->xml, '<protNFe') ? Complements::cancelRegister($number->xml, $response) : $response;
        $this->saveNumber($number, $proc);

        return $this->result($config, $model, $number, [
            'status' => 'cancelado',
            'status_sefaz' => $stat,
            'mensagem' => (string) $this->value($response, 'infEvento', 'xMotivo'),
            'protocolo_cancelamento' => $this->value($response, 'infEvento', 'nProt'),
            'xml_url' => $this->file($config, $number, 'xml', $proc),
        ]);
    }

    public function correct(object $order, object $config, array $fiscal, string $text, int $sequence): array
    {
        $number = $this->number((string) $order->id, 'nfe', (string) $config->ambiente);
        if (! $number?->chave) {
            throw new InvalidArgumentException('Nota não encontrada para a carta de correção.');
        }
        $tools = $this->tools($config, 'nfe');
        try {
            $response = $tools->sefazCCe((string) $number->chave, $text, $sequence);
        } catch (SoapException) {
            throw new InvalidArgumentException('A SEFAZ não respondeu. Tente enviar a carta de novo em instantes.');
        }
        $stat = (string) $this->value($response, 'infEvento', 'cStat');
        $ok = in_array($stat, ['135', '136'], true);

        return array_filter([
            'status' => $ok ? 'autorizado' : 'erro_autorizacao',
            'mensagem' => '['.$stat.'] '.$this->value($response, 'infEvento', 'xMotivo'),
            'sequencia' => $sequence,
            'xml_url' => $ok ? $this->file($config, $number, 'cce-'.$sequence.'.xml', $this->protocol($tools->lastRequest, $response)) : null,
        ], fn ($v) => $v !== null);
    }

    public function disable(object $config, string $model, string $serie, int $from, int $to, string $reason): array
    {
        $tools = $this->tools($config, $model);
        try {
            $response = $tools->sefazInutiliza((int) $serie, $from, $to, $reason);
        } catch (SoapException) {
            throw new InvalidArgumentException('A SEFAZ não respondeu. Tente inutilizar de novo em instantes.');
        }
        $stat = (string) $this->value($response, 'infInut', 'cStat');
        $ok = $stat === '102';
        $url = null;
        if ($ok) {
            [, $url] = MediaStorage::put('notas-fiscais', (string) $config->tenant_id.'/inutilizacoes', $this->protocol($tools->lastRequest, $response), 'application/xml', 'inutilizacao.xml');
        }

        return array_filter([
            'status' => $ok ? 'autorizado' : 'erro_autorizacao',
            'mensagem' => '['.$stat.'] '.$this->value($response, 'infInut', 'xMotivo'),
            'xml_url' => $url,
        ], fn ($v) => $v !== null);
    }

    public function test(object $config): array
    {
        $cert = $this->certificates->load($config);
        // Quem só emite NFS-e não tem CSC: o teste usa o serviço da NF-e.
        $tools = $this->tools($config, trim((string) $config->csc_token) !== '' ? 'nfce' : 'nfe');
        try {
            $response = $tools->sefazStatus();
        } catch (SoapException $e) {
            $this->misconfigured('a SEFAZ não respondeu ('.mb_substr($e->getMessage(), 0, 160).').');
        }
        $stat = (string) $this->value($response, 'retConsStatServ', 'cStat');
        $env = $config->ambiente === 'producao' ? 'produção' : 'homologação';
        $valid = 'Certificado de '.$cert->getCompanyName().' válido até '.$cert->getValidTo()->format('d/m/Y').'.';

        return $stat === '107'
            ? ['ok' => true, 'message' => 'SEFAZ '.$this->uf($config).' em operação ('.$env.'). '.$valid]
            : ['ok' => false, 'message' => 'SEFAZ '.$this->uf($config).' respondeu ['.$stat.'] '.$this->value($response, 'retConsStatServ', 'xMotivo').'. '.$valid];
    }

    /** A logo é lida da empresa a cada DANFE: não há nada para enviar. */
    public function sendLogo(object $config, ?string $png): array
    {
        return ['ok' => true, 'message' => $png === null ? 'A nota volta a sair sem logo.' : 'A logo já sai no DANFE gerado pelo sistema.'];
    }

    public function ref(object $order, string $model): string
    {
        return 'sefaz-'.$model.'-'.$order->id;
    }

    // --------------------------------------------------------------------- NFS-e

    /** NFS-e pela Sefin Nacional. Sem resposta, fica pendente e o reenvio consulta a DPS antes. */
    private function issueNfse(FiscalSale $sale): array
    {
        $c = $sale->config;
        $cert = $this->certificates->load($c);
        $number = $this->reserve($sale->order, $c, 'nfse');
        if ($number->xml) {
            // Já foi enviada: se virou NFS-e, vale a que está lá.
            $key = $number->chave ?: $this->nfse->keyOfDps($c, $cert, $this->nfse->dpsId($c, $number));
            if ($key) {
                return $this->authorizedNfse($c, $cert, $number, $key);
            }
        }
        $dps = $this->nfse->build($sale, $number, $cert);
        $this->saveNumber($number, $dps);
        [$status, $json] = $this->nfse->send($c, $cert, $dps);
        $key = (string) ($json['chaveAcesso'] ?? '');
        if ($status < 300 && preg_match('/^\d{50}$/', $key)) {
            return $this->authorizedNfse($c, $cert, $number, $key, $this->nfse->unpack((string) ($json['nfseXmlGZipB64'] ?? '')));
        }
        if (in_array('E0014', $this->nfse->codes($json), true)) {
            // A DPS já tinha virado nota num envio cuja resposta se perdeu.
            $key = $this->nfse->keyOfDps($c, $cert, $this->nfse->dpsId($c, $number));
            if ($key) {
                return $this->authorizedNfse($c, $cert, $number, $key);
            }
        }
        if ($status >= 500) {
            throw new ConnectionException('Sefin Nacional fora do ar (HTTP '.$status.').');
        }

        return $this->result($c, 'nfse', $number, ['status' => 'erro_autorizacao', 'status_sefaz' => (string) $status,
            'mensagem' => $this->nfse->errors($json)]);
    }

    private function refreshNfse(object $c, object $number, array $fiscal): array
    {
        $cert = $this->certificates->load($c);
        $key = $number->chave ?: $this->nfse->keyOfDps($c, $cert, $this->nfse->dpsId($c, $number));
        if (! $key) {
            return $this->result($c, 'nfse', $number, ['status' => $fiscal['status'] ?? 'erro_autorizacao',
                'mensagem' => 'A Sefin Nacional ainda não tem NFS-e desta venda.']);
        }
        if (($fiscal['status'] ?? '') === 'cancelado') {
            return $this->result($c, 'nfse', $number, ['status' => 'cancelado', 'mensagem' => (string) ($fiscal['mensagem'] ?? 'NFS-e cancelada.')]);
        }

        return $this->authorizedNfse($c, $cert, $number, $key);
    }

    private function cancelNfse(object $c, ?object $number, array $fiscal, string $reason): array
    {
        if (! $number?->chave || ($fiscal['status'] ?? '') !== 'autorizado') {
            throw new InvalidArgumentException('Só NFS-e autorizada pode ser cancelada.');
        }
        $cert = $this->certificates->load($c);
        $signed = $this->nfse->cancelEvent($c, (string) $number->chave, $reason, $cert);
        try {
            [$status, $json] = $this->nfse->event($c, $cert, (string) $number->chave, $signed);
        } catch (ConnectionException) {
            throw new InvalidArgumentException('A Sefin Nacional não respondeu. Tente cancelar de novo em instantes.');
        }
        if ($status >= 300) {
            throw new InvalidArgumentException('A Sefin Nacional não cancelou a NFS-e: '.$this->nfse->errors($json));
        }
        $event = $this->nfse->unpack((string) ($json['eventoXmlGZipB64'] ?? '')) ?: $signed;

        return $this->result($c, 'nfse', $number, [
            'status' => 'cancelado',
            'mensagem' => 'NFS-e cancelada na Sefin Nacional.',
            'numero' => $fiscal['numero'] ?? null,
            'xml_url' => $fiscal['xml_url'] ?? null,
            'danfe_url' => $fiscal['danfe_url'] ?? null,
            'cancelamento_xml_url' => $this->file($c, $number, 'cancelamento.xml', $event),
        ]);
    }

    /** NFS-e gerada: grava o XML e o DANFSe oficial (quando o ADN o entrega). */
    private function authorizedNfse(object $c, Certificate $cert, object $number, string $key, string $xml = ''): array
    {
        $xml = $xml !== '' ? $xml : (string) $this->nfse->nfse($c, $cert, $key);
        DB::table('fiscal_numbers')->where('id', $number->id)->update(['chave' => $key, 'updated_at' => now()->utc()]);
        $number->chave = $key;
        if ($xml !== '') {
            $this->saveNumber($number, $xml);
        }
        $pdf = $this->nfse->danfse($c, $cert, $key);

        return $this->result($c, 'nfse', $number, [
            'status' => 'autorizado',
            'mensagem' => 'NFS-e gerada pela Sefin Nacional.',
            'numero' => $xml !== '' ? $this->value($xml, 'infNFSe', 'nNFSe') : null,
            'serie' => null,
            'xml_url' => $xml !== '' ? $this->file($c, $number, 'xml', $xml) : null,
            'danfe_url' => $pdf ? $this->file($c, $number, 'danfse.pdf', $pdf) : null,
            'consulta_url' => 'https://www.nfse.gov.br/ConsultaPublica/',
        ]);
    }

    // ----------------------------------------------------------------- resposta

    /** Lê a resposta do envio (síncrono ou assíncrono) e grava XML e DANFE quando autorizada. */
    private function answer(Tools $tools, object $c, string $model, object $number, string $signed, string $response, array $previous = []): array
    {
        $lote = (string) ($this->value($response, 'retEnviNFe', 'cStat') ?? $this->value($response, 'retConsReciNFe', 'cStat'));
        if ($lote === '103') {
            return $this->result($c, $model, $number, [
                'status' => 'processando_autorizacao',
                'mensagem' => 'Lote recebido pela SEFAZ. Use Consultar para ver o resultado.',
                'recibo' => $this->value($response, 'infRec', 'nRec'),
            ]);
        }
        $stat = (string) $this->value($response, 'infProt', 'cStat');
        $reason = (string) ($this->value($response, 'infProt', 'xMotivo') ?? $this->value($response, null, 'xMotivo'));
        if ($stat === '') {
            return $this->result($c, $model, $number, ['status' => 'erro_autorizacao', 'status_sefaz' => $lote,
                'mensagem' => '['.$lote.'] '.$this->value($response, null, 'xMotivo')]);
        }
        if (in_array($stat, ['204', '539'], true)) {
            // Duplicidade: a nota já chegou à SEFAZ antes. Vale a que está lá.
            $found = $this->byKey($tools, $c, $model, $number, $signed)
                ?? (! empty($previous['chave_original']) ? $this->byKey($tools, $c, $model, $number, null, (string) $previous['chave_original']) : null);
            if ($found) {
                return $found;
            }
        }
        if (in_array($stat, self::AUTHORIZED, true) || in_array($stat, self::DENIED, true)) {
            return $this->authorized($c, $model, $number, Complements::toAuthorize($signed, $response), $stat, $reason);
        }

        return $this->result($c, $model, $number, ['status' => 'erro_autorizacao', 'status_sefaz' => $stat, 'mensagem' => '['.$stat.'] '.$reason]);
    }

    /** Consulta a nota pela chave. Devolve null quando a SEFAZ não a conhece. */
    private function byKey(Tools $tools, object $c, string $model, object $number, ?string $signed, ?string $key = null): ?array
    {
        try {
            $response = $tools->sefazConsultaChave($key ?? (string) $number->chave);
        } catch (SoapException $e) {
            // SEFAZ sem resposta também na consulta: a nota fica pendente e o reenvio tenta de novo
            throw new ConnectionException('SEFAZ sem resposta: '.$e->getMessage());
        }
        $stat = (string) $this->value($response, 'retConsSitNFe', 'cStat');
        $reason = (string) $this->value($response, 'retConsSitNFe', 'xMotivo');
        if (in_array($stat, ['101', '151', '155'], true)) {
            return $this->result($c, $model, $number, ['status' => 'cancelado', 'status_sefaz' => $stat, 'mensagem' => $reason]);
        }
        $prot = (string) $this->value($response, 'infProt', 'cStat');
        if (! in_array($prot, [...self::AUTHORIZED, ...self::DENIED], true)) {
            return null;
        }
        if ($key !== null) {
            // A nota que valeu é outra (a normal, quando a de contingência duplicou): guarda a chave dela.
            DB::table('fiscal_numbers')->where('id', $number->id)->update(['chave' => $key, 'updated_at' => now()->utc()]);
            $number->chave = $key;

            return $this->result($c, $model, $number, ['status' => in_array($prot, self::AUTHORIZED, true) ? 'autorizado' : 'denegado',
                'status_sefaz' => $prot, 'mensagem' => (string) $this->value($response, 'infProt', 'xMotivo'),
                'protocolo' => $this->value($response, 'infProt', 'nProt')]);
        }

        return $this->authorized($c, $model, $number, Complements::toAuthorize((string) $signed, $response), $prot, (string) $this->value($response, 'infProt', 'xMotivo'));
    }

    /** Nota com protocolo (autorizada ou denegada): grava o XML e o DANFE. */
    private function authorized(object $c, string $model, object $number, string $proc, string $stat, string $reason): array
    {
        $this->saveNumber($number, $proc);
        $ok = in_array($stat, self::AUTHORIZED, true);

        return $this->result($c, $model, $number, [
            'status' => $ok ? 'autorizado' : 'denegado',
            'status_sefaz' => $stat,
            'mensagem' => $reason,
            'protocolo' => $this->value($proc, 'infProt', 'nProt'),
            'xml_url' => $this->file($c, $number, 'xml', $proc),
            'danfe_url' => $ok ? $this->file($c, $number, 'pdf', $this->danfe($c, $model, $proc)) : null,
            'qrcode_url' => $this->value($proc, 'infNFeSupl', 'qrCode'),
            'consulta_url' => $this->value($proc, 'infNFeSupl', 'urlChave'),
            'recibo' => null,
        ]);
    }

    /** NFC-e em contingência offline: documento válido agora, transmitido depois. */
    private function offline(Tools $tools, FiscalSale $sale, object $number, string $why): array
    {
        $c = $sale->config;
        $original = $number->chave;
        $signed = $this->sign($tools, $this->builder->build($sale, 'nfce', $number, '9'));
        $this->saveNumber($number, $signed, '9');

        return $this->result($c, 'nfce', $number, [
            'status' => 'contingencia',
            'mensagem' => 'SEFAZ fora do ar: NFC-e emitida em contingência offline. Entregue o DANFCE; o sistema transmite sozinho quando a SEFAZ voltar.',
            'chave_original' => $original,
            'danfe_url' => $this->file($c, $number, 'pdf', $this->danfe($c, 'nfce', $signed)),
            'xml_url' => $this->file($c, $number, 'xml', $signed),
            'qrcode_url' => $this->value($signed, 'infNFeSupl', 'qrCode'),
            'detalhe' => mb_substr($why, 0, 200),
        ]);
    }

    /** Formato normalizado do sistema (o mesmo dos outros provedores). */
    private function result(object $c, string $model, object $number, array $data): array
    {
        return array_filter($data + [
            'provider' => 'sefaz_direto',
            'modelo' => $model,
            'ambiente' => $c->ambiente,
            'ref' => 'sefaz-'.$model.'-'.$number->order_id,
            'chave' => $number->chave,
            'numero' => (string) $number->numero,
            'serie' => (string) $number->serie,
        ], fn ($v) => $v !== null && $v !== '') + (array_key_exists('recibo', $data) ? ['recibo' => null] : []);
    }

    // -------------------------------------------------------------------- apoio

    private function tools(object $c, string $model): Tools
    {
        // Sem a extensão SOAP do PHP a biblioteca usa cURL, mas ainda pede as constantes
        defined('SOAP_1_1') || define('SOAP_1_1', 1);
        defined('SOAP_1_2') || define('SOAP_1_2', 2);
        $uf = $this->uf($c);
        if ($model === 'nfce' && (! trim((string) $c->csc_token) || ! trim((string) $c->csc_id))) {
            $this->misconfigured('a NFC-e precisa do CSC e do ID do CSC (gerados no site da SEFAZ do estado).');
        }
        $tools = new SefazTools((string) json_encode([
            'atualizacao' => now()->format('Y-m-d H:i:s'),
            'tpAmb' => $c->ambiente === 'producao' ? 1 : 2,
            'razaosocial' => (string) $c->razao_social,
            'cnpj' => FiscalCodes::digits((string) $c->cnpj),
            'siglaUF' => $uf,
            'schemes' => SefazXml::SCHEMES,
            'versao' => '4.00',
            'CSC' => trim((string) $c->csc_token),
            'CSCid' => trim((string) $c->csc_id),
        ]), $this->certificates->load($c));
        $tools->model($model === 'nfe' ? 55 : 65);
        if ($this->soap) {
            $tools->loadSoapClass($this->soap);
        }

        return $tools;
    }

    private function uf(object $c): string
    {
        $uf = mb_strtoupper(trim((string) (json_decode((string) ($c->endereco ?? ''), true)['state'] ?? '')));
        try {
            UFList::getCodeByUF($uf);
        } catch (\Throwable) {
            $this->misconfigured('informe a UF (estado) do endereço da empresa.');
        }

        return $uf;
    }

    /** Assina e valida no schema oficial. Erro de montagem vira mensagem para o lojista. */
    private function sign(Tools $tools, string $xml): string
    {
        try {
            return $tools->signNFe($xml);
        } catch (\Throwable $e) {
            throw new InvalidArgumentException('SEFAZ direto: a nota não passou na validação do leiaute: '.mb_substr($e->getMessage(), 0, 400));
        }
    }

    /** Número da nota desta venda: o mesmo em todas as tentativas. */
    private function reserve(object $order, object $c, string $model): object
    {
        $existing = $this->number((string) $order->id, $model, (string) $c->ambiente);
        if ($existing) {
            return $existing;
        }

        return DB::transaction(function () use ($order, $c, $model) {
            $cfg = DB::table('fiscal_config')->where('id', $c->id)->lockForUpdate()->first();
            [$serieCol, $numCol] = ['nfe' => ['serie_nfe', 'numero_nfe'], 'nfse' => ['serie_nfse', 'numero_nfse']][$model] ?? ['serie_nfce', 'numero_nfce'];
            $serie = max(0, (int) ($cfg->{$serieCol} ?? 1));
            $next = max(1, (int) ($cfg->{$numCol} ?? 1));
            // Pula número que já foi usado neste ambiente (ex.: contador voltado à mão)
            // Cada CNPJ (matriz ou filial) tem a sua sequência; números antigos, sem config_id, são da matriz.
            $used = (int) DB::table('fiscal_numbers')->where('tenant_id', $order->tenant_id)->where('modelo', $model)
                ->where('ambiente', $c->ambiente)->where('serie', $serie)
                ->where(fn ($q) => empty($c->store_id) ? $q->where('config_id', $c->id)->orWhereNull('config_id') : $q->where('config_id', $c->id))
                ->max('numero');
            $next = max($next, $used + 1);
            $row = [
                'id' => Schema::newId(), 'tenant_id' => $order->tenant_id, 'order_id' => $order->id, 'modelo' => $model, 'config_id' => $c->id,
                'ambiente' => (string) $c->ambiente, 'serie' => $serie, 'numero' => $next,
                'cnf' => str_pad((string) random_int(1, 99999998), 8, '0', STR_PAD_LEFT), 'tp_emis' => '1',
                'created_at' => now()->utc(), 'updated_at' => now()->utc(),
            ];
            DB::table('fiscal_numbers')->insert($row);
            DB::table('fiscal_config')->where('id', $c->id)->update([$serieCol => $serie, $numCol => $next + 1]);

            return (object) ($row + ['chave' => null, 'xml' => null]);
        });
    }

    private function number(string $orderId, string $model, string $env): ?object
    {
        return DB::table('fiscal_numbers')->where('order_id', $orderId)->where('modelo', $model)->where('ambiente', $env)->first();
    }

    private function saveNumber(object $number, string $xml, ?string $tpEmis = null): void
    {
        $key = $number->modelo === 'nfse' ? $number->chave : ($this->value($xml, 'infProt', 'chNFe') ?? $this->keyOf($xml) ?? $number->chave);
        $set = ['xml' => $xml, 'chave' => $key, 'updated_at' => now()->utc()] + ($tpEmis ? ['tp_emis' => $tpEmis] : []);
        DB::table('fiscal_numbers')->where('id', $number->id)->update($set);
        $number->xml = $xml;
        $number->chave = $key;
    }

    private function keyOf(string $xml): ?string
    {
        return preg_match('/Id="NFe(\d{44})"/', $xml, $m) ? $m[1] : null;
    }

    /** Grava XML ou PDF da nota no armazenamento do sistema, com nome aleatório. */
    private function file(object $c, object $number, string $kind, string $contents): string
    {
        $name = str_contains($kind, '.') ? $kind : ($kind === 'pdf' ? 'danfe.pdf' : 'nota.xml');
        [, $url] = MediaStorage::put('notas-fiscais', (string) $c->tenant_id.'/'.$number->modelo, $contents,
            str_ends_with($name, '.pdf') ? 'application/pdf' : 'application/xml', $name);

        return $url;
    }

    private function danfe(object $c, string $model, string $xml): string
    {
        $da = $model === 'nfe' ? new Danfe($xml) : new Danfce($xml);
        $da->creditsIntegratorFooter('Emitido pelo OmniFlow', false);

        return $da->render($this->logo((string) $c->tenant_id));
    }

    /** Logo da nota (ou a da empresa) em data URI, que o gerador de DANFE aceita. Só PNG ou JPG. */
    private function logo(string $tenantId): string
    {
        $t = DB::table('tenants')->where('id', $tenantId)->first(['logo_url', 'fiscal_logo_url']);
        foreach ([$t?->fiscal_logo_url, $t?->logo_url] as $url) {
            $path = MediaStorage::localPath($url);
            $bytes = $path ? MediaStorage::disk()->get($path) : null;
            $type = $bytes ? (@getimagesizefromstring($bytes)[2] ?? null) : null;
            if (in_array($type, [IMAGETYPE_PNG, IMAGETYPE_JPEG], true)) {
                return 'data://text/plain;base64,'.base64_encode($bytes);
            }
        }

        return '';
    }

    /** Pedido + protocolo num XML só (o que o contador guarda). Sem casar, fica a resposta da SEFAZ. */
    private function protocol(string $request, string $response): string
    {
        try {
            return Complements::toAuthorize($request, $response);
        } catch (\Throwable) {
            return $response;
        }
    }

    private function lote(): string
    {
        return substr(str_pad((string) hrtime(true), 15, '0', STR_PAD_LEFT), 0, 15);
    }

    /** Primeiro valor de uma tag, opcionalmente dentro de outra. Ignora o namespace. */
    private function value(string $xml, ?string $parent, string $tag): ?string
    {
        if ($xml === '') {
            return null;
        }
        $dom = new DOMDocument;
        if (! @$dom->loadXML($xml)) {
            return null;
        }
        $query = $parent ? '//*[local-name()="'.$parent.'"]//*[local-name()="'.$tag.'"]' : '//*[local-name()="'.$tag.'"]';
        $node = (new DOMXPath($dom))->query($query)->item(0);

        return $node ? trim($node->nodeValue) : null;
    }
}
