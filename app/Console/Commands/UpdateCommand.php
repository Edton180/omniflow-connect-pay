<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\BackupService;
use Illuminate\Console\Command;
use Throwable;

/**
 * Depois de enviar os arquivos de uma versão nova (cPanel, hospedagem, computador):
 * faz backup do banco, aplica as migrations e os dados padrão novos e limpa os caches.
 * Docker e VPS: use "sudo bash instalar.sh --atualizar", que já chama este comando.
 */
class UpdateCommand extends Command
{
    protected $signature = 'omniflow:atualizar {--sem-backup : Não faz o backup do banco antes}';

    protected $description = 'Aplica uma versão nova do OmniFlow (backup, migrations, dados padrão e caches)';

    public function handle(BackupService $backups): int
    {
        try {
            if (! $this->option('sem-backup')) {
                $this->info('Backup antes de atualizar: '.$backups->database());
            }
            $this->call('migrate', ['--force' => true]);
            $this->call('db:seed', ['--force' => true]);
            $this->call('optimize:clear');
            $this->call('storage:link', ['--force' => true]);
            if (app()->environment('production')) {
                $this->call('config:cache');
                $this->call('route:cache');
            }
            $this->info('OmniFlow atualizado para a versão '.config('app.version').'.');
        } catch (Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
