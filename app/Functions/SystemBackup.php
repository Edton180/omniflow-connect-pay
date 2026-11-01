<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\BackupService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Throwable;

/**
 * Super admin › Backup: system-backup {action: list|create|delete|restore, type?: banco|arquivos, name?}
 * O download sai por GET /api/backups/{name}.
 */
class SystemBackup extends ServerFunction
{
    public function __construct(private readonly BackupService $backups) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $name = (string) $request->input('name', '');
        try {
            switch ((string) $request->input('action', 'list')) {
                case 'create':
                    $created = $request->input('type') === 'arquivos' ? $this->backups->files() : $this->backups->database();
                    $this->backups->prune();

                    return ['success' => true, 'name' => $created, 'backups' => $this->backups->list()];
                case 'delete':
                    $this->backups->delete($name);

                    return ['success' => true, 'backups' => $this->backups->list()];
                case 'restore':
                    if ($request->input('confirm') !== 'RESTAURAR') {
                        $this->fail('Digite RESTAURAR para confirmar.');
                    }
                    $safety = $this->backups->restore($name);
                    Artisan::call('optimize:clear');

                    return ['success' => true, 'message' => "Banco restaurado. Antes, o estado atual foi salvo em {$safety}.", 'backups' => $this->backups->list()];
                default:
                    $free = @disk_free_space($this->backups->dir());

                    return [
                        'success' => true,
                        'backups' => $this->backups->list(),
                        'folder' => 'storage/app/private/backups',
                        'free_space' => $free === false ? null : (int) $free,
                        'keep' => BackupService::KEEP,
                    ];
            }
        } catch (\InvalidArgumentException|\RuntimeException $e) {
            $this->fail($e->getMessage());
        } catch (Throwable $e) {
            report($e);
            $this->fail('Não foi possível concluir: '.$e->getMessage());
        }
    }
}
