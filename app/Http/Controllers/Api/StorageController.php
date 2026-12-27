<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\DataException;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstPlan;
use App\Support\MediaStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

/**
 * Envio e exclusão de arquivos (logos, avatares, mídias das conversas,
 * comprovantes). Os arquivos ficam em storage/app/public/{bucket}/{caminho}
 * e são servidos em /files/{bucket}/{caminho}.
 */
class StorageController extends Controller
{
    private const BLOCKED_EXTENSIONS = ['php', 'phtml', 'phar', 'php3', 'php4', 'php5', 'php7', 'pht', 'html', 'htm', 'shtml', 'js', 'mjs', 'exe', 'sh', 'bat', 'cmd', 'com', 'cgi', 'pl', 'py', 'htaccess', 'xhtml', 'xht', 'xml', 'xsl', 'hta', 'jsp', 'asp', 'aspx', 'msi', 'dll', 'jar', 'vbs', 'ps1', 'scr', 'swf'];

    /** MIME types seguros permitidos (verificados via magic bytes). */
    private const ALLOWED_MIMES = [
        'image/jpeg',
        'image/png',
        'image/gif',
        'image/webp',
        'image/svg+xml', // só em buckets de branding
        'application/pdf',
        'audio/mpeg',
        'audio/ogg',
        'audio/webm',
        'video/mp4',
        'video/webm',
        'text/plain',
        'application/json',
    ];

    /** Dimensão máxima para imagens (evita DoS de memória em thumbnails). */
    private const MAX_IMAGE_DIMENSION = 4096;

    public function upload(Request $request, string $bucket): JsonResponse
    {
        $viewer = $this->authorizeBucket($bucket);
        $request->validate([
            'file' => ['required', 'file', 'max:65536'], // 64 MB
            'path' => ['required', 'string', 'max:500'],
            'upsert' => ['nullable'],
        ]);
        $path = $this->cleanPath((string) $request->input('path'));
        $this->authorizePath($viewer, $bucket, $path);

        // Permissão antes do conteúdo: substituir arquivo que já existe só na própria pasta
        $disk = MediaStorage::disk();
        $relative = $bucket.'/'.$path;
        $upsert = filter_var($request->input('upsert', false), FILTER_VALIDATE_BOOL);
        $exists = $disk->exists($relative);
        if ($exists && ! $upsert) {
            return DataController::error('Já existe um arquivo neste caminho.', 409, 'Duplicate');
        }
        // Todo arquivo novo fica numa pasta do próprio usuário ou da empresa dele (ex.: {empresa}/foto.png):
        // ninguém enche pastas comuns nem grava ao lado dos arquivos de outra empresa
        $this->authorizeOwnedPath($viewer, $path);

        $file = $request->file('file');
        // Documentos de Segurança do Trabalho: o plano da clínica limita o espaço (pasta = id da empresa)
        $sstTenant = $bucket === 'sst-docs' && preg_match('/^[0-9a-f-]{36}$/i', explode('/', $path)[0]) ? explode('/', $path)[0] : null;
        if ($sstTenant) {
            try {
                SstPlan::assertRoom($sstTenant, (int) $file->getSize() - ($exists ? (int) $disk->size($relative) : 0));
            } catch (DataException $e) {
                return DataController::error($e->getMessage(), 413, 'storage_full');
            }
        }
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $clientExt = strtolower((string) $file->getClientOriginalExtension());

        if (in_array($ext, self::BLOCKED_EXTENSIONS, true) || in_array($clientExt, self::BLOCKED_EXTENSIONS, true)) {
            return DataController::error('Tipo de arquivo não permitido.', 422, 'invalid_mime_type');
        }

        // Validação real de conteúdo (magic bytes)
        $realMime = $file->getMimeType() ?: 'application/octet-stream';
        if (! in_array($realMime, self::ALLOWED_MIMES, true)) {
            return DataController::error('Tipo de conteúdo não permitido (MIME real: '.$realMime.').', 422, 'invalid_mime_type');
        }

        // SVG só em buckets de branding e com restrição extra
        if ($realMime === 'image/svg+xml' || $ext === 'svg') {
            if (! in_array($bucket, ['branding', 'tenant-logos'], true)) {
                return DataController::error('SVG só é aceito para logos.', 422, 'invalid_mime_type');
            }
            // Rejeita SVGs com conteúdo ativo óbvio (script, onload, etc.)
            $content = @file_get_contents($file->getRealPath(), false, null, 0, 8192);
            if ($content !== false && preg_match('/<script|onload\s*=|onerror\s*=|javascript:/i', $content)) {
                return DataController::error('SVG contém conteúdo potencialmente perigoso.', 422, 'invalid_mime_type');
            }
        }

        // Para imagens raster: confirma que é imagem decodificável e limita dimensões
        if (str_starts_with($realMime, 'image/') && $realMime !== 'image/svg+xml') {
            $info = @getimagesize($file->getRealPath());
            if ($info === false) {
                return DataController::error('Arquivo de imagem inválido ou corrompido.', 422, 'invalid_mime_type');
            }
            [$width, $height] = $info;
            if ($width > self::MAX_IMAGE_DIMENSION || $height > self::MAX_IMAGE_DIMENSION) {
                return DataController::error('Imagem muito grande. Máximo '.self::MAX_IMAGE_DIMENSION.'px em cada lado.', 422, 'image_too_large');
            }
            if (($width * $height) > (self::MAX_IMAGE_DIMENSION * self::MAX_IMAGE_DIMENSION)) {
                return DataController::error('Imagem com demasiados pixels.', 422, 'image_too_large');
            }

            // Remove metadados EXIF/GPS (privacidade)
            $this->stripImageMetadata($file, $realMime);
        }

        $disk->putFileAs(dirname($relative), $file, basename($relative));
        if ($sstTenant) {
            SstPlan::forget($sstTenant);
        }

        return response()->json(['data' => [
            'path' => $path,
            'fullPath' => $relative,
            'id' => sha1($relative),
            'publicUrl' => MediaStorage::url($bucket, $path),
        ]]);
    }

    /**
     * Remove metadados EXIF (incluindo GPS) de JPEG e PNG usando GD.
     * O arquivo no disco temporário é sobrescrito sem os metadados.
     */
    private function stripImageMetadata(UploadedFile $file, string $mime): void
    {
        $path = $file->getRealPath();
        if (! $path || ! is_readable($path)) {
            return;
        }

        try {
            if ($mime === 'image/jpeg' && function_exists('imagecreatefromjpeg')) {
                $img = @imagecreatefromjpeg($path);
                if ($img !== false) {
                    imagejpeg($img, $path, 90);
                    imagedestroy($img);
                }
            } elseif ($mime === 'image/png' && function_exists('imagecreatefrompng')) {
                $img = @imagecreatefrompng($path);
                if ($img !== false) {
                    // Preserva transparência
                    imagealphablending($img, false);
                    imagesavealpha($img, true);
                    imagepng($img, $path, 6);
                    imagedestroy($img);
                }
            }
            // GIF e WebP ficam sem strip nativo (sem dependências extras)
        } catch (\Throwable) {
            // Falha silenciosa: melhor gravar o original do que quebrar o upload
        }
    }

    public function remove(Request $request, string $bucket): JsonResponse
    {
        $viewer = $this->authorizeBucket($bucket);
        $paths = (array) $request->input('paths', []);
        $removed = [];
        foreach ($paths as $p) {
            $path = $this->cleanPath((string) $p);
            $this->authorizePath($viewer, $bucket, $path);
            $this->authorizeOwnedPath($viewer, $path);
            if (MediaStorage::disk()->delete($bucket.'/'.$path)) {
                if ($bucket === 'sst-docs') {
                    SstPlan::forget(explode('/', $path)[0]);
                }
                $removed[] = ['name' => basename($path), 'path' => $path];
            }
        }

        return response()->json(['data' => $removed]);
    }

    public function list(Request $request, string $bucket): JsonResponse
    {
        $viewer = $this->authorizeBucket($bucket);
        $folder = $this->cleanPath((string) $request->input('path', ''), true);
        if ($folder !== '') {
            $this->authorizePath($viewer, $bucket, $folder.'/x');
        } elseif (! $viewer->isSuperAdmin) {
            return response()->json(['data' => []]);
        }
        $disk = MediaStorage::disk();
        $out = [];
        foreach ($disk->files(trim($bucket.'/'.$folder, '/')) as $file) {
            $out[] = [
                'name' => basename($file),
                'id' => sha1($file),
                'updated_at' => date(DATE_ATOM, $disk->lastModified($file)),
                'metadata' => ['size' => $disk->size($file), 'mimetype' => $disk->mimeType($file)],
            ];
        }

        return response()->json(['data' => $out]);
    }

    private function authorizeBucket(string $bucket): Viewer
    {
        abort_unless(in_array($bucket, MediaStorage::BUCKETS, true), 404, 'Pasta de arquivos desconhecida.');
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401, 'Entre no sistema para enviar arquivos.');

        return $viewer;
    }

    /**
     * Quando a primeira pasta do caminho é um id (empresa ou usuário), só quem
     * pertence a ela pode gravar ou apagar ali.
     */
    private function authorizePath(Viewer $viewer, string $bucket, string $path): void
    {
        if ($viewer->isSuperAdmin || ($bucket === 'branding' && $viewer->canPlatform('site'))) {
            return;
        }
        if ($bucket === 'branding') {
            abort(403, 'Somente o administrador do sistema altera a identidade visual.');
        }
        // XML e DANFE das notas são gravados só pelo sistema, nunca pela tela
        abort_if($bucket === 'notas-fiscais', 403, 'As notas fiscais são gravadas só pelo sistema.');
        $first = explode('/', $path)[0];
        if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $first)) {
            abort_unless($first === $viewer->id || in_array($first, $viewer->tenantIds, true), 403, 'Sem permissão para esta pasta.');
        }
    }

    /**
     * Enviar, apagar ou substituir um arquivo só vale dentro de uma pasta do próprio usuário ou da
     * empresa dele (em qualquer nível do caminho, ex.: broadcast/{empresa}/...). Arquivos de pastas
     * comuns (logo do sistema, página inicial, mídias de outras empresas) só o administrador do
     * sistema altera.
     */
    private function authorizeOwnedPath(Viewer $viewer, string $path): void
    {
        // Pastas comuns (logo do sistema, site): também quem tem a área Aparência e site
        if ($viewer->isSuperAdmin || $viewer->canPlatform('site')) {
            return;
        }
        $owned = array_merge([$viewer->id], $viewer->tenantIds);
        foreach (explode('/', dirname($path)) as $segment) {
            if (in_array(strtolower($segment), $owned, true)) {
                return;
            }
        }
        abort(403, 'Sem permissão para alterar este arquivo.');
    }

    private function cleanPath(string $path, bool $allowEmpty = false): string
    {
        $path = trim(str_replace('\\', '/', $path), '/');
        $path = preg_replace('#/+#', '/', $path);
        abort_if(str_contains($path, '..') || str_contains($path, "\0"), 422, 'Caminho inválido.');
        abort_if(! $allowEmpty && $path === '', 422, 'Caminho inválido.');

        return $path;
    }
}
