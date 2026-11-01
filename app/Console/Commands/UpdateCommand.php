<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\BackupService;
use App\Services\System\UpdateService;
use App\Support\Audit;
use Illuminate\Console\Command;
use Throwable;

/**
 * Atualiza o OmniFlow sem tirar do ar (os webhooks dos canais continuam recebendo).
 *
 *  php artisan omniflow:atualizar --github           baixa a versão mais nova publicada e aplica
 *  php artisan omniflow:atualizar --pacote=omniflow.zip  aplica um pacote baixado
 *  php artisan omniflow:atualizar                    depois de enviar os arquivos por cima (cPanel/FTP):
 *                                                    backup, migrations, dados padrão e caches
 * Docker e VPS com git: use "sudo bash instalar.sh --atualizar", que chama este comando.
 */
class UpdateCommand extends Command
{
    protected $signature = 'omniflow:atualizar
        {--github : Baixa e aplica a versão mais nova publicada no GitHub}
        {--pacote= : Caminho de um omniflow.zip para aplicar}
        {--forcar : Permite aplicar uma versão mais antiga}
        {--sem-backup : Não faz o backup do banco antes}
        {--sem-pausa : Uso interno (a pausa da fila já foi feita)}';

    protected $description = 'Atualiza o OmniFlow com backup, sem derrubar os canais, e volta sozinho se algo falhar';

    public function handle(BackupService $backups, UpdateService $updates): int
    {
        if ($this->option('github') || $this->option('pacote')) {
            try {
                $zip = (string) $this->option('pacote');
                if ($this->option('github')) {
                    $this->info('Baixando a versão mais nova...');
                    $d = $updates->download();
                    $zip = $d['file'];
                    $this->line("Pacote {$d['version']} baixado e conferido.");
                }
                if (! is_file($zip)) {
                    $this->error("Pacote não encontrado: {$zip}");

                    return self::FAILURE;
                }
                $r = $updates->apply($zip, (bool) $this->option('forcar'), fn ($m) => $this->line($m));
                $this->info("OmniFlow atualizado: {$r['from']} → {$r['to']} ({$r['files']} arquivos).");

                return self::SUCCESS;
            } catch (Throwable $e) {
                $this->error($e->getMessage());

                return self::FAILURE;
            }
        }

        // Arquivos já enviados por cima: só banco, dados padrão e caches
        $lock = $updates->dir().'/lock';
        $pause = ! $this->option('sem-pausa') && ! UpdateService::updating();
        if ($pause) {
            file_put_contents($lock, (string) getmypid());
        }
        $safety = null;
        try {
            if (! $this->option('sem-backup')) {
                $safety = $backups->database();
                $this->info('Backup antes de atualizar: '.$safety);
            }
            try {
                if ($this->call('migrate', ['--force' => true]) !== 0) {
                    throw new \RuntimeException('As migrations falharam.');
                }
            } catch (Throwable $e) {
                if ($safety) {
                    $this->warn('Migration falhou: voltando o banco para o backup '.$safety);
                    $backups->restore($safety);
                }
                throw $e;
            }
            $this->call('db:seed', ['--force' => true]);
            $this->call('optimize:clear');
            $this->call('storage:link', ['--force' => true]);
            if (app()->environment('production')) {
                $this->call('config:cache');
                $this->call('route:cache');
            }
            if (! $this->option('sem-pausa')) {
                $this->call('queue:restart');
                Audit::log('system.updated', ['to' => config('app.version'), 'via' => 'terminal', 'backup' => $safety], 'system');
            }
            $this->info('OmniFlow atualizado para a versão '.config('app.version').'.');
        } catch (Throwable $e) {
            $this->error($e->getMessage());
            if (! $this->option('sem-pausa')) {
                Audit::log('system.update_failed', ['error' => mb_substr($e->getMessage(), 0, 500), 'via' => 'terminal'], 'system');
            }

            return self::FAILURE;
        } finally {
            if ($pause) {
                @unlink($lock);
            }
        }

        return self::SUCCESS;
    }
}
