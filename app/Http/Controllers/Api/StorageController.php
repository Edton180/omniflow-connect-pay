<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Support\MediaStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Envio e exclusão de arquivos (logos, avatares, mídias das conversas,
 * comprovantes). Os arquivos ficam em storage/app/public/{bucket}/{caminho}
 * e são servidos em /files/{bucket}/{caminho}.
 */
class StorageController extends Controller
{
    private const BLOCKED_EXTENSIONS = ['php', 'phtml', 'phar', 'php3', 'php4', 'php5', 'php7', 'pht', 'html', 'htm', 'shtml', 'js', 'mjs', 'exe', 'sh', 'bat', 'cmd', 'com', 'cgi', 'pl', 'py', 'htaccess', 'xhtml', 'xht', 'xml', 'xsl', 'hta', 'jsp', 'asp', 'aspx', 'msi', 'dll', 'jar', 'vbs', 'ps1', 'scr', 'swf'];

    public function upload(Request $request, string $bucket): JsonResponse
    {
        $viewer = $this->authorizeBucket($bucket);
        $request->validate([
            'file' => ['required', 'file', 'max:65536'],
            'path' => ['required', 'string', 'max:500'],
            'upsert' => ['nullable'],
        ]);
        $path = $this->cleanPath((string) $request->input('path'));
        $this->authorizePath($viewer, $bucket, $path);

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $clientExt = strtolower((string) $request->file('file')->getClientOriginalExtension());
        if (in_array($ext, self::BLOCKED_EXTENSIONS, true) || in_array($clientExt, self::BLOCKED_EXTENSIONS, true)) {
            return DataController::error('Tipo de arquivo não permitido.', 422, 'invalid_mime_type');
        }
        if ($ext === 'svg' && ! in_array($bucket, ['branding', 'tenant-logos'], true)) {
            return DataController::error('SVG só é aceito para logos.', 422, 'invalid_mime_type');
        }

        $disk = MediaStorage::disk();
        $relative = $bucket.'/'.$path;
        $upsert = filter_var($request->input('upsert', false), FILTER_VALIDATE_BOOL);
        if ($disk->exists($relative)) {
            if (! $upsert) {
                return DataController::error('Já existe um arquivo neste caminho.', 409, 'Duplicate');
            }
            // Substituir um arquivo que já existe: só na própria pasta (empresa ou usuário)
            $this->authorizeOwnedPath($viewer, $path);
        }
        $disk->putFileAs(dirname($relative), $request->file('file'), basename($relative));

        return response()->json(['data' => [
            'path' => $path,
            'fullPath' => $relative,
            'id' => sha1($relative),
            'publicUrl' => MediaStorage::url($bucket, $path),
        ]]);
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
        if ($viewer->isSuperAdmin) {
            return;
        }
        if ($bucket === 'branding') {
            abort(403, 'Somente o administrador do sistema altera a identidade visual.');
        }
        $first = explode('/', $path)[0];
        if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $first)) {
            abort_unless($first === $viewer->id || in_array($first, $viewer->tenantIds, true), 403, 'Sem permissão para esta pasta.');
        }
    }

    /**
     * Apagar ou substituir um arquivo existente só vale dentro de uma pasta do próprio usuário ou da
     * empresa dele (em qualquer nível do caminho, ex.: broadcast/{empresa}/...). Arquivos de pastas
     * comuns (logo do sistema, página inicial, mídias de outras empresas) só o administrador do
     * sistema altera.
     */
    private function authorizeOwnedPath(Viewer $viewer, string $path): void
    {
        if ($viewer->isSuperAdmin) {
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
