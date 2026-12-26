<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst\Esocial;

use App\Data\DataException;
use DOMDocument;
use DOMXPath;
use Illuminate\Support\Facades\Http;
use NFePHP\Common\Certificate;

/**
 * Comunicação com os serviços do eSocial (SOAP 1.1 com certificado do cliente):
 * envio de lote de eventos e consulta do resultado do processamento.
 */
class EsocialClient
{
    private const URLS = [
        1 => [
            'send' => 'https://webservices.envio.esocial.gov.br/servicos/empregador/enviarloteeventos/WsEnviarLoteEventos.svc',
            'check' => 'https://webservices.consulta.esocial.gov.br/servicos/empregador/consultarloteeventos/WsConsultarLoteEventos.svc',
        ],
        2 => [
            'send' => 'https://webservices.producaorestrita.esocial.gov.br/servicos/empregador/enviarloteeventos/WsEnviarLoteEventos.svc',
            'check' => 'https://webservices.producaorestrita.esocial.gov.br/servicos/empregador/consultarloteeventos/WsConsultarLoteEventos.svc',
        ],
    ];

    private const SEND_NS = 'http://www.esocial.gov.br/servicos/empregador/lote/eventos/envio/v1_1_0';

    private const CHECK_NS = 'http://www.esocial.gov.br/servicos/empregador/lote/eventos/envio/consulta/retornoProcessamento/v1_1_0';

    public function __construct(private readonly Certificate $cert, private readonly int $environment) {}

    /** Documento do transmissor (titular do certificado): [tpInsc, nrInsc]. */
    public static function transmitter(Certificate $cert): array
    {
        $cnpj = preg_replace('/\D/', '', (string) $cert->getCnpj()) ?? '';
        if (strlen($cnpj) === 14) {
            return [1, $cnpj];
        }
        $cpf = preg_replace('/\D/', '', (string) $cert->getCpf()) ?? '';
        if (strlen($cpf) === 11) {
            return [2, $cpf];
        }
        throw new DataException('O certificado não traz CNPJ nem CPF do titular.', 422, 'certificate');
    }

    /**
     * Envia um lote (até 50 eventos assinados do mesmo empregador, grupo 2 = não periódicos).
     *
     * @param  array<string,string>  $events  Id => XML assinado
     * @return array{ok: bool, protocol: ?string, code: string, message: string, errors: string[]}
     */
    public function send(int $tpInsc, string $nrInsc, array $events): array
    {
        [$tt, $tn] = self::transmitter($this->cert);
        $items = '';
        foreach ($events as $id => $xml) {
            $items .= '<evento Id="'.htmlspecialchars($id, ENT_XML1).'">'.$xml.'</evento>';
        }
        $lote = '<eSocial xmlns="http://www.esocial.gov.br/schema/lote/eventos/envio/v1_1_1">'
            .'<envioLoteEventos grupo="2"><ideEmpregador><tpInsc>'.$tpInsc.'</tpInsc><nrInsc>'.$nrInsc.'</nrInsc></ideEmpregador>'
            .'<ideTransmissor><tpInsc>'.$tt.'</tpInsc><nrInsc>'.$tn.'</nrInsc></ideTransmissor>'
            .'<eventos>'.$items.'</eventos></envioLoteEventos></eSocial>';
        $body = '<v1:EnviarLoteEventos><v1:loteEventos>'.$lote.'</v1:loteEventos></v1:EnviarLoteEventos>';
        $x = $this->call('send', self::SEND_NS, self::SEND_NS.'/ServicoEnviarLoteEventos/EnviarLoteEventos', $body);
        $code = $this->text($x, '//*[local-name()="retornoEnvioLoteEventos"]/*[local-name()="status"]/*[local-name()="cdResposta"]');

        return [
            'ok' => $code === '201',
            'protocol' => $this->text($x, '//*[local-name()="protocoloEnvio"]') ?: null,
            'code' => $code,
            'message' => $this->text($x, '//*[local-name()="retornoEnvioLoteEventos"]/*[local-name()="status"]/*[local-name()="descResposta"]'),
            'errors' => $this->occurrences($x, $x->query('//*[local-name()="retornoEnvioLoteEventos"]/*[local-name()="status"]')->item(0)),
        ];
    }

    /**
     * Consulta o processamento de um lote.
     *
     * @return array{done: bool, code: string, message: string, events: array<string, array{ok: bool, receipt: ?string, code: string, message: string, errors: string[]}>}
     */
    public function check(string $protocol): array
    {
        $req = '<eSocial xmlns="http://www.esocial.gov.br/schema/lote/eventos/envio/consulta/retornoProcessamento/v1_0_0">'
            .'<consultaLoteEventos><protocoloEnvio>'.htmlspecialchars($protocol, ENT_XML1).'</protocoloEnvio></consultaLoteEventos></eSocial>';
        $body = '<v1:ConsultarLoteEventos><v1:consulta>'.$req.'</v1:consulta></v1:ConsultarLoteEventos>';
        $x = $this->call('check', self::CHECK_NS, self::CHECK_NS.'/ServicoConsultarLoteEventos/ConsultarLoteEventos', $body);
        $status = '//*[local-name()="retornoProcessamentoLoteEventos"]/*[local-name()="status"]';
        $code = $this->text($x, $status.'/*[local-name()="cdResposta"]');
        $events = [];
        foreach ($x->query('//*[local-name()="retornoEventos"]/*[local-name()="evento"]') as $ev) {
            $proc = $x->query('.//*[local-name()="processamento"]', $ev)->item(0);
            $c = $proc ? $this->text($x, './*[local-name()="cdResposta"]', $proc) : '';
            $events[$ev->getAttribute('Id')] = [
                'ok' => in_array($c, ['201', '202'], true),
                'receipt' => $this->text($x, './/*[local-name()="recibo"]/*[local-name()="nrRecibo"]', $ev) ?: null,
                'code' => $c,
                'message' => $proc ? $this->text($x, './*[local-name()="descResposta"]', $proc) : '',
                'errors' => $this->occurrences($x, $proc),
            ];
        }

        return ['done' => $code !== '101', 'code' => $code, 'message' => $this->text($x, $status.'/*[local-name()="descResposta"]'), 'events' => $events];
    }

    private function call(string $service, string $ns, string $action, string $body): DOMXPath
    {
        $envelope = '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:v1="'.$ns.'">'
            .'<soapenv:Header/><soapenv:Body>'.$body.'</soapenv:Body></soapenv:Envelope>';
        $dir = sys_get_temp_dir().'/omniflow-esocial-'.bin2hex(random_bytes(8));
        @mkdir($dir, 0700);
        try {
            file_put_contents($dir.'/cert.pem', (string) $this->cert);
            file_put_contents($dir.'/key.pem', (string) $this->cert->privateKey);
            chmod($dir.'/key.pem', 0600);
            $res = Http::withOptions(['cert' => $dir.'/cert.pem', 'ssl_key' => $dir.'/key.pem'])
                ->withHeaders(['Content-Type' => 'text/xml; charset=utf-8', 'SOAPAction' => '"'.$action.'"'])
                ->timeout(60)->connectTimeout(15)
                ->withBody($envelope, 'text/xml; charset=utf-8')
                ->post(self::URLS[$this->environment][$service]);
        } catch (\Throwable $e) {
            throw new DataException('Não foi possível falar com o eSocial agora: '.mb_substr($e->getMessage(), 0, 200), 502, 'unreachable');
        } finally {
            foreach (glob($dir.'/*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir($dir);
        }
        $dom = new DOMDocument;
        if (! @$dom->loadXML((string) $res->body())) {
            throw new DataException('O eSocial respondeu fora do padrão (HTTP '.$res->status().').', 502, 'bad_response');
        }
        $x = new DOMXPath($dom);
        $fault = $this->text($x, '//*[local-name()="Fault"]/*[local-name()="faultstring"]');
        if ($fault !== '') {
            throw new DataException('O eSocial recusou a comunicação: '.mb_substr($fault, 0, 300), 502, 'fault');
        }

        return $x;
    }

    private function text(DOMXPath $x, string $path, ?\DOMNode $ctx = null): string
    {
        $n = $x->query($path, $ctx)->item(0);

        return $n ? trim((string) $n->textContent) : '';
    }

    /** @return string[] */
    private function occurrences(DOMXPath $x, ?\DOMNode $ctx): array
    {
        if (! $ctx) {
            return [];
        }
        $out = [];
        foreach ($x->query('.//*[local-name()="ocorrencia"]', $ctx) as $o) {
            $code = $this->text($x, './*[local-name()="codigo"]', $o);
            $desc = $this->text($x, './*[local-name()="descricao"]', $o);
            $where = $this->text($x, './*[local-name()="localizacao"]', $o);
            $type = $this->text($x, './*[local-name()="tipo"]', $o);
            $out[] = trim(($type === '2' ? 'Aviso ' : '').$code.': '.$desc.($where ? ' ('.$where.')' : ''));
        }

        return $out;
    }
}
