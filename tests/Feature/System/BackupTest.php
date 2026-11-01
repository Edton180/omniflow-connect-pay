<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Models\User;
use App\Services\System\BackupService;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use ZipArchive;

/**
 * Backup completo (banco + arquivos + manifest + SHA-256), conferência de integridade,
 * envio em partes pelo painel, restauração dos arquivos e auditoria das ações.
 */
class BackupTest extends TestCase
{
    use RefreshDatabase;

    private BackupService $backups;

    protected function setUp(): void
    {
        parent::setUp();
        $this->backups = app(BackupService::class);
        foreach (glob($this->backups->dir().'/omniflow-*') ?: [] as $f) {
            @unlink($f);
        }
        @mkdir(storage_path('app/public/teste-backup'), 0755, true);
        file_put_contents(storage_path('app/public/teste-backup/logo.txt'), 'LOGO');
    }

    protected function tearDown(): void
    {
        foreach (glob($this->backups->dir().'/omniflow-*') ?: [] as $f) {
            @unlink($f);
        }
        @unlink(storage_path('app/public/teste-backup/logo.txt'));
        @rmdir(storage_path('app/public/teste-backup'));
        parent::tearDown();
    }

    public function test_completo_conferido_enviado_em_partes_e_arquivos_restaurados(): void
    {
        $name = $this->backups->full();
        $this->assertStringStartsWith('omniflow-completo-', $name);
        $path = $this->backups->dir().'/'.$name;
        $this->assertFileExists($path.'.sha256');
        $zip = new ZipArchive;
        $zip->open($path);
        $manifest = json_decode($zip->getFromName('manifest.json'), true);
        $this->assertSame(config('app.version'), $manifest['version']);
        $this->assertNotFalse($zip->locateName('database.sql.gz'));
        $this->assertSame('LOGO', $zip->getFromName('public/teste-backup/logo.txt'));
        $zip->close();
        $this->assertTrue($this->backups->verify($name)['ok']);
        $this->assertSame('completo', collect($this->backups->list())->firstWhere('name', $name)['type']);

        // arquivo adulterado: a conferência recusa
        $copy = $this->backups->dir().'/omniflow-completo-20200101-000000-abcd.zip';
        copy($path, $copy);
        copy($path.'.sha256', $copy.'.sha256');
        file_put_contents($copy, 'x', FILE_APPEND);
        $this->assertFalse($this->backups->verify(basename($copy))['ok']);

        // envio pelo painel em 3 partes, como faz a tela
        $admin = SuperAdmin::create('root@backup.test', 'segredo123', 'Root');
        $this->actingAs(User::find($admin));
        $bytes = file_get_contents($path);
        $parts = str_split($bytes, (int) ceil(strlen($bytes) / 3));
        $res = null;
        foreach ($parts as $i => $part) {
            $res = $this->post('/api/backups/upload', [
                'upload_id' => str_repeat('a', 32), 'index' => $i, 'total' => count($parts), 'name' => 'meu-backup.zip',
                'chunk' => UploadedFile::fake()->createWithContent('parte', $part),
            ], ['Accept' => 'application/json'])->assertOk()->json();
        }
        $this->assertTrue($res['done']);
        $this->assertTrue($res['check']['ok'], $res['check']['message']);
        $this->assertStringStartsWith('omniflow-enviado-completo-', $res['name']);
        $this->assertSame(hash('sha256', $bytes), hash_file('sha256', $this->backups->dir().'/'.$res['name']));

        // parte fora de ordem é recusada
        $this->post('/api/backups/upload', ['upload_id' => str_repeat('b', 32), 'index' => 1, 'total' => 2, 'name' => 'x.zip',
            'chunk' => UploadedFile::fake()->createWithContent('parte', 'x')], ['Accept' => 'application/json'])->assertStatus(409);

        // restauração dos arquivos
        unlink(storage_path('app/public/teste-backup/logo.txt'));
        $this->assertGreaterThanOrEqual(1, $this->backups->restoreFiles($path));
        $this->assertSame('LOGO', file_get_contents(storage_path('app/public/teste-backup/logo.txt')));

        // download e auditoria
        $this->get('/api/backups/'.$name)->assertOk()->assertHeader('X-Checksum-SHA256', trim(file_get_contents($path.'.sha256')));
        $this->assertTrue(DB::table('audit_logs')->where('action', 'backup.uploaded')->exists());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'backup.downloaded')->exists());
    }

    public function test_recusa_backup_de_versao_mais_nova(): void
    {
        $name = $this->backups->full();
        $path = $this->backups->dir().'/'.$name;
        $zip = new ZipArchive;
        $zip->open($path);
        $m = json_decode($zip->getFromName('manifest.json'), true);
        $m['version'] = '99.0.0';
        $zip->addFromString('manifest.json', json_encode($m));
        $zip->close();
        @unlink($path.'.sha256');
        $this->expectExceptionMessage('mais nova que a instalada');
        $this->backups->restoreAny($name);
    }
}
