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
        {--manter=7 : Quantos backups de cada tipo manter}';

    protected $description = 'Backup do banco (e dos arquivos) em storage/app/private/backups';

    public function handle(BackupService $backups): int
    {
        try {
            $this->info('Banco: '.$backups->database());
            if ($this->option('arquivos')) {
                $this->info('Arquivos: '.$backups->files());
            }
            $removed = $backups->prune(max(1, (int) $this->option('manter')));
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
