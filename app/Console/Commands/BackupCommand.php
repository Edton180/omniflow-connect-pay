<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\BackupService;
use Illuminate\Console\Command;
use Throwable;

class BackupCommand extends Command
{
    protected $signature = 'omniflow:backup
        {--arquivos : Também guarda os arquivos enviados (storage/app/public) em .zip}
        {--completo : Backup completo num arquivo só (banco + arquivos + manifest)}
        {--manter= : Quantos backups de cada tipo manter (padrão OMNIFLOW_BACKUP_KEEP ou 7)}';

    protected $description = 'Backup do banco (e dos arquivos) em storage/app/private/backups';

    public function handle(BackupService $backups): int
    {
        try {
            if ($this->option('completo')) {
                $this->info('Completo: '.$backups->full());
            } else {
                $this->info('Banco: '.$backups->database());
            }
            if ($this->option('arquivos')) {
                $this->info('Arquivos: '.$backups->files());
            }
            $removed = $backups->prune(max(1, (int) ($this->option('manter') ?: config('omniflow.backup_keep', 7))));
            if ($removed) {
                $this->line("Backups antigos removidos: {$removed}");
            }
            $this->line('Pasta: '.$backups->dir());
        } catch (Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
