<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Admin;

use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\System\BackupService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

/**
 * Download e envio de backups (só o super admin).
 * O download aceita continuação (Range) para arquivos grandes; o envio vai em partes
 * de até alguns MB (funciona em hospedagens com limite baixo de upload do PHP).
 */
class BackupController extends Controller
{
    public function download(string $name, BackupService $backups): BinaryFileResponse
    {
        abort_unless(Viewer::current()->isSuperAdmin, 403, 'Apenas o super admin baixa backups.');
        try {
            $path = $backups->path($name);
        } catch (InvalidArgumentException $e) {
            abort(404, $e->getMessage());
        }
        $headers = ['Cache-Control' => 'no-store'];
        if (is_file($path.'.sha256')) {
            $headers['X-Checksum-SHA256'] = trim((string) file_get_contents($path.'.sha256'));
        }
        \App\Support\Audit::log('backup.downloaded', ['name' => $name]);

        return response()->download($path, $name, $headers);
    }

    /** POST /api/backups/upload  {upload_id, index, total, name, chunk: arquivo} */
    public function upload(Request $request, BackupService $backups): JsonResponse
    {
        abort_unless(Viewer::current()->isSuperAdmin, 403, 'Apenas o super admin envia backups.');
        $data = $request->validate([
            'upload_id' => ['required', 'regex:/^[A-Za-z0-9]{16,64}$/'],
            'index' => ['required', 'integer', 'min:0'],
            'total' => ['required', 'integer', 'min:1', 'max:100000'],
            'name' => ['required', 'string', 'max:200'],
            'chunk' => ['required', 'file'],
        ]);
        $tmpDir = $backups->dir().'/tmp';
        @mkdir($tmpDir, 0750, true);
        $part = $tmpDir.'/'.$data['upload_id'].'.part';
        $expected = is_file($part.'.n') ? (int) file_get_contents($part.'.n') : 0;
        if ((int) $data['index'] !== $expected) {
            return response()->json(['success' => false, 'error' => 'Parte fora de ordem.', 'next' => $expected], 409);
        }
        $max = (int) config('omniflow.backup_upload_max_mb', 4096) * 1024 * 1024;
        $chunk = $request->file('chunk');
        if ((is_file($part) ? filesize($part) : 0) + $chunk->getSize() > $max) {
            @unlink($part);
            @unlink($part.'.n');

            return response()->json(['success' => false, 'error' => 'O backup passa do limite de envio configurado.'], 413);
        }
        $out = fopen($part, 'ab');
        $in = fopen($chunk->getRealPath(), 'rb');
        stream_copy_to_stream($in, $out);
        fclose($in);
        fclose($out);
        file_put_contents($part.'.n', (string) ($expected + 1));

        if ($expected + 1 < (int) $data['total']) {
            return response()->json(['success' => true, 'next' => $expected + 1]);
        }
        @unlink($part.'.n');
        try {
            $name = $backups->import($part, $data['name']);
            $check = $backups->verify($name);
        } catch (Throwable $e) {
            @unlink($part);

            return response()->json(['success' => false, 'error' => $e->getMessage()], 422);
        }
        \App\Support\Audit::log('backup.uploaded', ['name' => $name, 'original' => $data['name']]);

        return response()->json(['success' => true, 'done' => true, 'name' => $name, 'check' => $check, 'backups' => $backups->list()]);
    }
}
