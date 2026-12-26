<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

/**
 * Anúncio de onde veio a mensagem (clique para WhatsApp no Facebook e no Instagram).
 *
 * A API oficial manda o objeto "referral" na primeira mensagem; a conexão por QR Code (BOB e
 * Evolution Go) traz os mesmos dados em contextInfo.externalAdReply. Os dois viram o mesmo formato.
 */
final class AdReferral
{
    /** @return array<string, string> vazio quando a mensagem não veio de anúncio */
    public static function fromWaba(array $message): array
    {
        $r = $message['referral'] ?? null;
        if (! is_array($r)) {
            return [];
        }

        return self::clean([
            'source_id' => $r['source_id'] ?? null,
            'source_type' => $r['source_type'] ?? null,
            'source_url' => $r['source_url'] ?? null,
            'headline' => $r['headline'] ?? null,
            'body' => $r['body'] ?? null,
            'ctwa_clid' => $r['ctwa_clid'] ?? null,
        ]);
    }

    /** Mensagem no formato do whatsmeow: procura o externalAdReply em qualquer tipo de mensagem. */
    public static function fromWhatsmeow(array $message): array
    {
        foreach ($message as $node) {
            if (! is_array($node)) {
                continue;
            }
            $ad = $node['contextInfo']['externalAdReply'] ?? $node['ContextInfo']['ExternalAdReply'] ?? null;
            if (! is_array($ad)) {
                continue;
            }
            $get = fn (string ...$keys) => collect($keys)->map(fn ($k) => $ad[$k] ?? null)->first(fn ($v) => is_scalar($v) && $v !== '');
            $out = self::clean([
                'source_id' => $get('sourceID', 'sourceId', 'SourceID'),
                'source_type' => $get('sourceType', 'SourceType'),
                'source_url' => $get('sourceURL', 'sourceUrl', 'SourceURL'),
                'headline' => $get('title', 'Title'),
                'body' => $get('body', 'Body'),
                'ctwa_clid' => $get('ctwaClid', 'CtwaClid'),
            ]);
            // Link com prévia comum também usa externalAdReply: só conta com identificador do anúncio
            if (isset($out['source_id']) || isset($out['ctwa_clid'])) {
                return $out;
            }
        }

        return [];
    }

    /** @param  array<string, mixed>  $data */
    private static function clean(array $data): array
    {
        $out = [];
        foreach ($data as $k => $v) {
            if (is_scalar($v) && ($v = trim((string) $v)) !== '') {
                $out[$k] = mb_substr($v, 0, 500);
            }
        }

        return $out;
    }
}
