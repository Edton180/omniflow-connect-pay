<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst\Esocial;

use DOMDocument;
use DOMElement;
use NFePHP\Common\Certificate;
use NFePHP\Common\Signer;

/**
 * XML dos eventos de SST do eSocial no leiaute S-1.3: montagem, conferência com os esquemas
 * oficiais (XSD em resources/esocial) e assinatura XMLDSig (RSA-SHA256, C14N) com o certificado A1.
 */
class EsocialXml
{
    public const VERSION = 'v_S_01_03_00';

    /** Evento => elemento raiz e arquivo do esquema. */
    public const EVENTS = [
        'S-2210' => 'evtCAT',
        'S-2220' => 'evtMonit',
        'S-2221' => 'evtToxic',
        'S-2240' => 'evtExpRisco',
        'S-3000' => 'evtExclusao',
    ];

    private DOMDocument $doc;

    /** Começa um evento: devolve o documento e o elemento do evento (com o Id). */
    public function start(string $event, string $id): DOMElement
    {
        $root = self::EVENTS[$event];
        $this->doc = new DOMDocument('1.0', 'UTF-8');
        $this->doc->preserveWhiteSpace = false;
        $esocial = $this->doc->createElementNS('http://www.esocial.gov.br/schema/evt/'.$root.'/'.self::VERSION, 'eSocial');
        $this->doc->appendChild($esocial);
        $evt = $this->doc->createElement($root);
        $evt->setAttribute('Id', $id);
        $esocial->appendChild($evt);

        return $evt;
    }

    /** Acrescenta um filho; valor null não entra (campo opcional). Array = grupo com filhos. */
    public function add(DOMElement $parent, string $name, mixed $value = []): ?DOMElement
    {
        if ($value === null) {
            return null;
        }
        $el = $this->doc->createElement($name);
        $parent->appendChild($el);
        if (is_array($value)) {
            foreach ($value as $k => $v) {
                $this->add($el, (string) $k, $v);
            }
        } else {
            $el->appendChild($this->doc->createTextNode((string) $value));
        }

        return $el;
    }

    public function xml(): string
    {
        return (string) $this->doc->saveXML($this->doc->documentElement);
    }

    /**
     * Identificação do evento: "ID" + tipo de inscrição + inscrição com zeros à direita (14) +
     * data e hora (AAAAMMDDHHMMSS) + sequencial de 5 dígitos.
     */
    public static function eventId(int $tpInsc, string $nrInsc, ?int $seq = null): string
    {
        return 'ID'.$tpInsc.str_pad($nrInsc, 14, '0', STR_PAD_RIGHT).now('America/Sao_Paulo')->format('YmdHis')
            .str_pad((string) ($seq ?? random_int(1, 99999)), 5, '0', STR_PAD_LEFT);
    }

    /**
     * Confere o XML com o esquema oficial. Sem assinatura, usa uma cópia do esquema em que a
     * assinatura é opcional (o XML só é assinado na hora de enviar ou baixar).
     *
     * @return string[] erros em português (vazio = válido)
     */
    public static function validate(string $event, string $xml, bool $signed): array
    {
        $dom = new DOMDocument;
        if (! @$dom->loadXML($xml)) {
            return ['XML inválido.'];
        }
        $prev = libxml_use_internal_errors(true);
        libxml_clear_errors();
        $ok = $dom->schemaValidate(self::schema(self::EVENTS[$event], $signed));
        $errors = $ok ? [] : array_map(fn ($e) => self::message($e->message), libxml_get_errors());
        libxml_clear_errors();
        libxml_use_internal_errors($prev);

        return array_values(array_unique($errors));
    }

    /** Assina o evento (assinatura envelopada no fim do elemento eSocial). */
    public static function sign(string $xml, Certificate $cert): string
    {
        return Signer::sign($cert, $xml, 'eSocial', '', OPENSSL_ALGO_SHA256, [true, false, null, null]);
    }

    public static function schema(string $root, bool $signed): string
    {
        $dir = resource_path('esocial/'.self::VERSION);
        if ($signed) {
            return $dir.'/'.$root.'.xsd';
        }
        $tmp = sys_get_temp_dir().'/omniflow-esocial-'.self::VERSION.'-'.substr(md5_file($dir.'/'.$root.'.xsd') ?: '', 0, 8);
        $file = $tmp.'/'.$root.'.xsd';
        if (! is_file($file)) {
            @mkdir($tmp, 0700, true);
            foreach (['tipos.xsd', 'xmldsig-core-schema.xsd'] as $f) {
                copy($dir.'/'.$f, $tmp.'/'.$f);
            }
            $src = (string) file_get_contents($dir.'/'.$root.'.xsd');
            file_put_contents($file.'.part', str_replace('<xs:element ref="ds:Signature" />', '<xs:element ref="ds:Signature" minOccurs="0" />', $src));
            rename($file.'.part', $file);
        }

        return $file;
    }

    /** Mensagem do libxml em português simples. */
    private static function message(string $m): string
    {
        $m = trim(preg_replace('/\{[^}]*\}/', '', $m) ?? $m);
        if (preg_match("/Element '(\\w+)': \\[facet '(pattern|enumeration|minLength|maxLength|length)'\\]/", $m, $x)) {
            return 'Campo '.$x[1].': valor fora do formato aceito pelo eSocial.';
        }
        if (preg_match("/Element '(\\w+)': This element is not expected\\. Expected is .*?\\( (\\w+) \\)/", $m, $x)) {
            return 'Falta o campo '.$x[2].' (antes de '.$x[1].').';
        }
        if (preg_match("/Element '(\\w+)': Missing child element\\(s\\)\\. Expected is .*?\\( (\\w+) \\)/", $m, $x)) {
            return 'Falta o campo '.$x[2].' em '.$x[1].'.';
        }
        if (preg_match("/Element '(\\w+)': '([^']*)' is not a valid value/", $m, $x)) {
            return 'Campo '.$x[1].': o valor "'.$x[2].'" não é aceito pelo eSocial.';
        }

        return $m;
    }
}
