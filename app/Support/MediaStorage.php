<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Arquivos enviados e recebidos (avatares, logos, mídias das conversas). Ficam no
 * disco "public" (storage/app/public) separados por "bucket" e são servidos pela
 * rota /files/{bucket}/{caminho}.
 */
class MediaStorage
{
    public const BUCKETS = ['avatars', 'tenant-logos', 'ticket-media', 'payment-proofs', 'menu-media', 'branding'];

    private const EXTENSIONS = [
        'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif',
        'video/mp4' => 'mp4', 'video/3gpp' => '3gp', 'video/quicktime' => 'mov',
        'audio/ogg' => 'ogg', 'audio/mpeg' => 'mp3', 'audio/mp4' => 'm4a', 'audio/aac' => 'aac', 'audio/amr' => 'amr', 'audio/webm' => 'webm', 'audio/wav' => 'wav',
        'application/pdf' => 'pdf', 'text/plain' => 'txt', 'text/csv' => 'csv',
        'application/zip' => 'zip', 'application/msword' => 'doc',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        'application/vnd.ms-excel' => 'xls',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
        'image/svg+xml' => 'svg',
    ];

    public static function disk(): \Illuminate\Contracts\Filesystem\Filesystem
    {
        return Storage::disk((string) config('evolution-go.media_disk', 'public'));
    }

    public static function extensionFor(?string $mime, ?string $filename = null): string
    {
        if ($filename && ($ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION)))) {
            return preg_replace('/[^a-z0-9]/', '', $ext) ?: 'bin';
        }
        $mime = strtolower(trim(explode(';', (string) $mime)[0]));

        return self::EXTENSIONS[$mime] ?? 'bin';
    }

    /** Grava o conteúdo e devolve [caminho no bucket, URL pública]. */
    public static function put(string $bucket, string $folder, string $contents, ?string $mime = null, ?string $filename = null): array
    {
        $name = Str::uuid().'.'.self::extensionFor($mime, $filename);
        $path = trim($folder, '/').'/'.now()->format('Y/m').'/'.$name;
        self::disk()->put($bucket.'/'.$path, $contents);

        return [$path, self::url($bucket, $path)];
    }

    public static function url(string $bucket, string $path): string
    {
        return rtrim((string) config('app.url'), '/').'/files/'.$bucket.'/'.ltrim($path, '/');
    }

    /**
     * Se a URL aponta para um arquivo deste servidor, devolve o caminho no disco
     * (ex.: "ticket-media/tenant/2026/10/x.jpg"); senão, null.
     */
    public static function localPath(?string $url): ?string
    {
        if (! $url) {
            return null;
        }
        $path = parse_url($url, PHP_URL_PATH) ?: '';
        $appHost = parse_url((string) config('app.url'), PHP_URL_HOST);
        $host = parse_url($url, PHP_URL_HOST);
        if ($host && $appHost && strcasecmp($host, $appHost) !== 0) {
            return null;
        }
        if (! preg_match('#^/files/([a-z0-9-]+)/(.+)$#', $path, $m) || ! in_array($m[1], self::BUCKETS, true)) {
            return null;
        }
        $relative = $m[1].'/'.rawurldecode($m[2]);
        if (str_contains($relative, '..')) {
            return null;
        }

        return self::disk()->exists($relative) ? $relative : null;
    }
}
