<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Admin;

use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\System\BackupService;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Download de um backup (só o super admin). */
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

        return response()->download($path, $name, ['Cache-Control' => 'no-store']);
    }
}
