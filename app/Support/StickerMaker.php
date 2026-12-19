<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Prepara a figurinha no formato que o WhatsApp exige: WebP 512x512 (fundo transparente,
 * imagem centralizada) e até 500 KB. Sem isso a Evolution Go recusa GIF, a API oficial da
 * Meta recusa PNG/JPG e figurinhas grandes chegam cortadas. O arquivo convertido fica em
 * ticket-media/figurinhas-webp e é reaproveitado (o nome vem do conteúdo).
 */
class StickerMaker
{
    private const SIZE = 512;

    private const MAX_BYTES = 500 * 1024;

    /** Devolve a URL pública da versão WebP, ou a própria URL quando não dá para converter. */
    public static function prepare(string $url): string
    {
        if (! function_exists('imagecreatefromstring') || ! function_exists('imagewebp')) {
            return $url;
        }
        try {
            $contents = self::read($url);
            if ($contents === null || $contents === '') {
                return $url;
            }
            $hash = sha1($contents);
            $relative = 'figurinhas-webp/'.substr($hash, 0, 2).'/'.$hash.'.webp';
            $disk = MediaStorage::disk();
            if ($disk->exists('ticket-media/'.$relative)) {
                return MediaStorage::url('ticket-media', $relative);
            }
            $webp = self::convert($contents);
            if ($webp === null) {
                return $url;
            }
            $disk->put('ticket-media/'.$relative, $webp);

            return MediaStorage::url('ticket-media', $relative);
        } catch (Throwable $e) {
            Log::info('Figurinha enviada sem conversão para WebP', ['error' => $e->getMessage()]);

            return $url;
        }
    }

    /** Converte qualquer imagem (PNG, JPG, GIF, WebP) em WebP 512x512 com transparência. */
    public static function convert(string $contents): ?string
    {
        $src = @imagecreatefromstring($contents);
        if ($src === false) {
            return null;
        }
        $w = imagesx($src);
        $h = imagesy($src);
        if ($w < 1 || $h < 1) {
            imagedestroy($src);

            return null;
        }
        $scale = min(self::SIZE / $w, self::SIZE / $h);
        $nw = max(1, (int) round($w * $scale));
        $nh = max(1, (int) round($h * $scale));

        $dst = imagecreatetruecolor(self::SIZE, self::SIZE);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
        imagealphablending($dst, true);
        imagecopyresampled($dst, $src, intdiv(self::SIZE - $nw, 2), intdiv(self::SIZE - $nh, 2), 0, 0, $nw, $nh, $w, $h);
        imagesavealpha($dst, true);
        imagedestroy($src);

        $out = null;
        foreach ([85, 70, 55, 40] as $quality) {
            ob_start();
            imagewebp($dst, null, $quality);
            $out = (string) ob_get_clean();
            if (strlen($out) <= self::MAX_BYTES) {
                break;
            }
        }
        imagedestroy($dst);

        return $out !== '' ? $out : null;
    }

    private static function read(string $url): ?string
    {
        $local = MediaStorage::localPath($url);
        if ($local) {
            return MediaStorage::disk()->get($local);
        }
        // URL digitada na tela: não lê endereços da rede interna do servidor
        if (! \App\Services\Events\EventBus::allowedUrl($url)) {
            return null;
        }
        $res = Http::timeout(20)->get($url);

        return $res->successful() && strlen($res->body()) <= 10 * 1024 * 1024 ? $res->body() : null;
    }
}
