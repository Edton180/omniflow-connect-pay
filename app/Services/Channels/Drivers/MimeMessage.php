<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

/**
 * Leitor simples de e-mail MIME: cabeçalhos, texto (ou HTML convertido) e
 * anexos, com decodificação base64 / quoted-printable e conversão para UTF-8.
 */
class MimeMessage
{
    /** @var array<string, string> */
    public array $headers = [];

    public ?string $plain = null;

    public ?string $html = null;

    /** @var array<int, array{name: string, type: string, content: string}> */
    public array $attachments = [];

    public static function parse(string $raw): self
    {
        $msg = new self;
        [$headers, $body] = self::split($raw);
        $msg->headers = $headers;
        $msg->walk($headers, $body);

        return $msg;
    }

    public function header(string $name): ?string
    {
        $v = $this->headers[strtolower($name)] ?? null;

        return $v === null ? null : trim($v);
    }

    /** @return array{0: ?string, 1: ?string} [e-mail, nome] */
    public function from(): array
    {
        $from = (string) ($this->header('reply-to') ?: $this->header('from'));
        if (preg_match('/^\s*"?([^"<]*?)"?\s*<([^>]+)>/', $from, $m)) {
            return [trim($m[2]), trim($m[1]) ?: null];
        }
        $email = trim($from);

        return [filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null, null];
    }

    public function text(): string
    {
        if ($this->plain !== null && trim($this->plain) !== '') {
            return $this->plain;
        }
        $html = (string) $this->html;
        $html = preg_replace(['#<(script|style)[^>]*>.*?</\1>#is', '#<br\s*/?>#i', '#</(p|div|tr|li|h\d)>#i'], ['', "\n", "\n"], $html);

        return trim(html_entity_decode(strip_tags((string) $html), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    }

    /** Remove a citação da mensagem anterior ("Em ... escreveu:" / linhas com ">"). */
    public static function stripQuoted(string $text): string
    {
        $text = str_replace("\r\n", "\n", $text);
        $patterns = ['/\n\s*(Em|On) .{5,200}(escreveu|wrote):\s*\n.*/su', '/\n-{2,}\s*(Mensagem original|Original Message)\s*-{2,}.*/siu', '/\n_{10,}\n.*/su'];
        foreach ($patterns as $p) {
            $text = (string) preg_replace($p, '', $text);
        }
        $lines = array_filter(explode("\n", $text), fn ($l) => ! str_starts_with(ltrim($l), '>'));

        return trim(implode("\n", $lines));
    }

    private function walk(array $headers, string $body): void
    {
        $type = strtolower($headers['content-type'] ?? 'text/plain');
        $mime = trim(explode(';', $type)[0]);

        if (str_starts_with($mime, 'multipart/')) {
            $boundary = self::param($headers['content-type'] ?? '', 'boundary');
            if (! $boundary) {
                return;
            }
            $parts = preg_split('/\r?\n--'.preg_quote($boundary, '/').'(?:--)?\s*\r?\n/', "\n".$body);
            foreach (array_slice($parts, 1) as $part) {
                if (trim($part) === '' || str_starts_with(trim($part), '--')) {
                    continue;
                }
                [$h, $b] = self::split($part);
                $this->walk($h, $b);
            }

            return;
        }

        $content = self::decode($body, $headers['content-transfer-encoding'] ?? '');
        $disposition = strtolower($headers['content-disposition'] ?? '');
        $name = self::param($headers['content-disposition'] ?? '', 'filename') ?: self::param($headers['content-type'] ?? '', 'name');

        if (! $name && ! str_starts_with($disposition, 'attachment') && in_array($mime, ['text/plain', 'text/html'], true)) {
            $charset = self::param($headers['content-type'] ?? '', 'charset') ?: 'UTF-8';
            $content = self::utf8($content, $charset);
            if ($mime === 'text/plain') {
                $this->plain ??= $content;
            } else {
                $this->html ??= $content;
            }

            return;
        }
        if ($content !== '' && count($this->attachments) < 5) {
            $this->attachments[] = ['name' => $name ? self::decodeWords($name) : 'anexo', 'type' => $mime, 'content' => $content];
        }
    }

    /** @return array{0: array<string, string>, 1: string} */
    private static function split(string $raw): array
    {
        $raw = ltrim($raw, "\r\n");
        $pos = strpos($raw, "\r\n\r\n");
        $sep = 4;
        if ($pos === false || (($p2 = strpos($raw, "\n\n")) !== false && $p2 < $pos)) {
            $pos = strpos($raw, "\n\n");
            $sep = 2;
        }
        if ($pos === false) {
            return [[], $raw];
        }
        $headerText = preg_replace('/\r?\n[ \t]+/', ' ', substr($raw, 0, $pos));
        $headers = [];
        foreach (preg_split('/\r?\n/', (string) $headerText) as $line) {
            if (str_contains($line, ':')) {
                [$k, $v] = explode(':', $line, 2);
                $k = strtolower(trim($k));
                $headers[$k] ??= self::decodeWords(trim($v));
            }
        }

        return [$headers, substr($raw, $pos + $sep)];
    }

    private static function decode(string $body, string $encoding): string
    {
        return match (strtolower(trim($encoding))) {
            'base64' => (string) base64_decode(preg_replace('/\s+/', '', $body)),
            'quoted-printable' => quoted_printable_decode($body),
            default => $body,
        };
    }

    private static function param(string $header, string $name): ?string
    {
        if (preg_match('/'.$name.'\*?=(?:"([^"]*)"|([^;\s]+))/i', $header, $m)) {
            $v = $m[1] !== '' ? $m[1] : $m[2];
            if (preg_match("/^([\w-]+)''(.*)$/", $v, $x)) { // RFC 2231
                return self::utf8(rawurldecode($x[2]), $x[1]);
            }

            return $v;
        }

        return null;
    }

    private static function decodeWords(string $value): string
    {
        if (! str_contains($value, '=?')) {
            return $value;
        }
        $decoded = @iconv_mime_decode($value, ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8');

        return $decoded !== false ? $decoded : $value;
    }

    private static function utf8(string $text, string $charset): string
    {
        $charset = strtoupper(trim($charset, '"\' '));
        if ($charset === '' || $charset === 'UTF-8' || $charset === 'US-ASCII') {
            return mb_check_encoding($text, 'UTF-8') ? $text : mb_convert_encoding($text, 'UTF-8', 'ISO-8859-1');
        }
        $out = @mb_convert_encoding($text, 'UTF-8', $charset);

        return $out !== false ? $out : $text;
    }
}
