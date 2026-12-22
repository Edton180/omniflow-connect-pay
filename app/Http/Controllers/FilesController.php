<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers;

use App\Support\MediaStorage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Serve os arquivos enviados: /files/{bucket}/{caminho}.
 * Comprovantes de pagamento exigem login; os demais usam nomes aleatórios (UUID).
 */
class FilesController extends Controller
{
    private const PRIVATE_BUCKETS = ['payment-proofs', 'sst-docs'];

    public function show(string $bucket, string $path): StreamedResponse
    {
        abort_unless(in_array($bucket, MediaStorage::BUCKETS, true), 404);
        abort_if(str_contains($path, '..'), 404);
        if (in_array($bucket, self::PRIVATE_BUCKETS, true)) {
            // Comprovantes e laudos de SST: só o administrador do sistema e quem é da empresa dona do arquivo
            abort_unless(auth()->check(), 403);
            $viewer = \App\Data\Viewer::current();
            abort_unless($viewer->isSuperAdmin || in_array(explode('/', $path)[0], $viewer->tenantIds, true), 403);
        }
        $relative = $bucket.'/'.$path;
        $disk = MediaStorage::disk();
        abort_unless($disk->exists($relative), 404);

        $mime = $disk->mimeType($relative) ?: 'application/octet-stream';
        $inline = preg_match('#^(image|video|audio)/|^application/pdf$#', $mime) === 1;
        // SVG enviado por usuário é baixado, não exibido (evita script embutido)
        if ($mime === 'image/svg+xml' && $bucket !== 'branding') {
            $inline = false;
        }

        $headers = [];
        // Arquivo enviado por usuário nunca roda script na origem do sistema, mesmo aberto direto na
        // barra de endereço (o PDF fica de fora: o leitor do navegador não abre em página isolada)
        if ($mime !== 'application/pdf') {
            $headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox";
        }

        return $disk->response($relative, basename($path), $headers + [
            'Content-Type' => $mime,
            'Cache-Control' => in_array($bucket, self::PRIVATE_BUCKETS, true) ? 'private, max-age=600' : 'public, max-age=2592000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ], $inline ? 'inline' : 'attachment');
    }
}
