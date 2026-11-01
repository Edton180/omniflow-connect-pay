<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\BackupService;
use Illuminate\Console\Command;
use Throwable;

class RestoreCommand extends Command
{
    protected $signature = 'omniflow:restaurar {arquivo? : Nome do backup .sql.gz (sem ele, lista os disponíveis)} {--forcar : Não pede confirmação}';

    protected $description = 'Restaura um backup do banco (faz antes um backup do estado atual)';

    public function handle(BackupService $backups): int
    {
        $name = (string) $this->argument('arquivo');
        if ($name === '') {
            $this->table(['Nome', 'Tipo', 'Tamanho', 'Data'], array_map(fn ($b) => [$b['name'], $b['type'], round($b['size'] / 1048576, 2).' MB', $b['created_at']], $backups->list()));

            return self::SUCCESS;
        }
        if (! $this->option('forcar') && ! $this->confirm("Restaurar {$name}? Os dados atuais serão substituídos (um backup deles é feito antes).")) {
            return self::FAILURE;
        }
        try {
            $safety = $backups->restore($name);
            $this->call('optimize:clear');
            $this->info("Restaurado. Backup do estado anterior: {$safety}");
        } catch (Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
