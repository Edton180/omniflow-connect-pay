<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Services\System\BackupService;
use App\Services\System\UpdateService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Tests\TestCase;
use ZipArchive;

/**
 * Atualização por pacote numa instalação de teste (pasta temporária): troca os arquivos,
 * preserva .env e storage, guarda cópia para voltar, pausa a fila só durante a troca e
 * reverte sozinha quando algo falha.
 */
class UpdateTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    private UpdateService $updates;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.version' => '11.0.0']);
        $this->root = sys_get_temp_dir().'/of-update-'.Str::random(6);
        $this->write($this->root, [
            'artisan' => '<?php', 'config/app.php' => "<?php return ['version' => '11.0.0'];",
            'app/A.php' => 'velho', '.env' => 'APP_KEY=segredo', 'storage/app/public/logo.png' => 'LOGO',
        ]);
        $this->updates = app(UpdateService::class);
        $this->updates->target = $this->root;
        $this->updates->after = fn () => 'migrations ok';
        @unlink($this->updates->dir().'/lock');
        @unlink($this->updates->dir().'/history.json');
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->root));
        @unlink($this->updates->dir().'/progress.json');
        @unlink($this->updates->dir().'/history.json');
        foreach (glob(app(BackupService::class)->dir().'/omniflow-*') ?: [] as $f) {
            @unlink($f);
        }
        parent::tearDown();
    }

    private function write(string $base, array $files): void
    {
        foreach ($files as $rel => $content) {
            @mkdir(dirname($base.'/'.$rel), 0755, true);
            file_put_contents($base.'/'.$rel, $content);
        }
    }

    private function package(string $version, array $extra = []): string
    {
        $zip = new ZipArchive;
        $file = sys_get_temp_dir().'/of-pkg-'.Str::random(6).'.zip';
        $zip->open($file, ZipArchive::CREATE);
        foreach ([
            'artisan' => '<?php', 'config/app.php' => "<?php return ['version' => '{$version}'];",
            'vendor/autoload.php' => '<?php', 'public/index.php' => '<?php', 'public/build/index.html' => '<html>',
            'app/A.php' => 'novo', 'app/B.php' => 'arquivo novo',
            '.env' => 'APP_KEY=invasor', 'storage/app/public/logo.png' => 'TROCADO',
        ] + $extra as $rel => $content) {
            $zip->addFromString($rel, $content);
        }
        $zip->close();

        return $file;
    }

    public function test_aplica_preservando_dados_e_registra(): void
    {
        $paused = null;
        $this->updates->after = function () use (&$paused) {
            $paused = UpdateService::updating(); // a fila fica em espera durante a troca

            return 'ok';
        };
        $r = $this->updates->apply($this->package('11.1.0'));

        $this->assertSame('11.1.0', $r['to']);
        $this->assertTrue($paused);
        $this->assertFalse(UpdateService::updating());
        $this->assertSame('novo', file_get_contents($this->root.'/app/A.php'));
        $this->assertSame('arquivo novo', file_get_contents($this->root.'/app/B.php'));
        $this->assertSame('APP_KEY=segredo', file_get_contents($this->root.'/.env'));
        $this->assertSame('LOGO', file_get_contents($this->root.'/storage/app/public/logo.png'));
        $this->assertFileExists(app(BackupService::class)->dir().'/'.$r['snapshot']);
        $this->assertSame('ok', $this->updates->history()[0]['status']);
        $this->assertSame('done', $this->updates->progress()['state']);
        $this->assertTrue(DB::table('audit_logs')->where('action', 'system.updated')->exists());

        // e dá para voltar pela cópia
        $this->updates->restoreSnapshot($r['snapshot']);
        $this->assertSame('velho', file_get_contents($this->root.'/app/A.php'));
        $this->assertFileDoesNotExist($this->root.'/app/B.php');
    }

    public function test_reverte_os_arquivos_se_a_troca_falhar(): void
    {
        @mkdir($this->root.'/app/C.php/bloqueado', 0755, true); // não dá para gravar um arquivo aqui
        try {
            $this->updates->apply($this->package('11.1.0', ['app/C.php' => 'x', 'app/Z.php' => 'z']));
            $this->fail('Deveria falhar');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Revertido: arquivos', $e->getMessage());
        }
        $this->assertSame('velho', file_get_contents($this->root.'/app/A.php'));
        $this->assertFileDoesNotExist($this->root.'/app/B.php');
        $this->assertSame('erro', $this->updates->history()[0]['status']);
        $this->assertFalse(UpdateService::updating());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'system.update_failed')->exists());
    }

    public function test_recusa_versao_antiga_e_pacote_invalido(): void
    {
        try {
            $this->updates->apply($this->package('10.0.0'));
            $this->fail('Deveria recusar');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('mais antiga', $e->getMessage());
        }
        $zip = new ZipArchive;
        $bad = sys_get_temp_dir().'/of-bad.zip';
        $zip->open($bad, ZipArchive::CREATE | ZipArchive::OVERWRITE);
        $zip->addFromString('leia.txt', 'x');
        $zip->close();
        $this->expectExceptionMessage('não é um pacote do OmniFlow');
        $this->updates->apply($bad);
    }
}
