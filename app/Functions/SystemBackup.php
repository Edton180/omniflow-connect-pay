<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\BackupService;
use App\Support\Audit;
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
                    $type = (string) $request->input('type', 'completo');
                    $created = match ($type) {
                        'arquivos' => $this->backups->files(),
                        'banco' => $this->backups->database(),
                        default => $this->backups->full(),
                    };
                    $this->backups->prune((int) config('omniflow.backup_keep', BackupService::KEEP));
                    Audit::log('backup.created', ['name' => $created, 'type' => $type], 'backup');

                    return ['success' => true, 'name' => $created, 'backups' => $this->backups->list()];
                case 'verify':
                    return ['success' => true] + $this->backups->verify($name);
                case 'delete':
                    $this->backups->delete($name);
                    Audit::log('backup.deleted', ['name' => $name], 'backup');

                    return ['success' => true, 'backups' => $this->backups->list()];
                case 'restore':
                    if ($request->input('confirm') !== 'RESTAURAR') {
                        $this->fail('Digite RESTAURAR para confirmar.');
                    }
                    Audit::log('backup.restore_started', ['name' => $name], 'backup');
                    $r = $this->backups->restoreAny($name);
                    Artisan::call('optimize:clear');
                    Audit::log('backup.restored', ['name' => $name, 'safety' => $r['safety']], 'backup');

                    return ['success' => true, 'message' => $r['message']." Antes, o estado atual foi salvo em {$r['safety']}.", 'backups' => $this->backups->list()];
                default:
                    $free = @disk_free_space($this->backups->dir());

                    return [
                        'success' => true,
                        'backups' => $this->backups->list(),
                        'folder' => 'storage/app/private/backups',
                        'free_space' => $free === false ? null : (int) $free,
                        'keep' => (int) config('omniflow.backup_keep', BackupService::KEEP),
                        'upload_max_mb' => (int) config('omniflow.backup_upload_max_mb', 4096),
                        'chunk_mb' => self::chunkMb(),
                        'schedule' => ['banco' => 'todo dia às 02:00', 'completo' => 'domingo às 03:00'],
                    ];
            }
        } catch (\InvalidArgumentException|\RuntimeException $e) {
            $this->fail($e->getMessage());
        } catch (Throwable $e) {
            report($e);
            $this->fail('Não foi possível concluir: '.$e->getMessage());
        }
    }

    /** Tamanho de cada parte do envio, abaixo do limite de upload do PHP desta hospedagem. */
    private static function chunkMb(): int
    {
        $bytes = function (string $v): int {
            $n = (int) $v;

            return match (strtolower(substr(trim($v), -1))) { 'g' => $n * 1024 ** 3, 'm' => $n * 1024 ** 2, 'k' => $n * 1024, default => $n };
        };
        $limit = min($bytes((string) ini_get('upload_max_filesize') ?: '2M'), $bytes((string) ini_get('post_max_size') ?: '8M'));

        return max(1, min(20, (int) floor($limit / 1024 / 1024) - 1));
    }
}
