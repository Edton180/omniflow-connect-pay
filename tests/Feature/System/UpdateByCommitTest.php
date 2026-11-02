<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Services\System\UpdateService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;
use Tests\TestCase;

/**
 * Atualização pelo último código do GitHub (sem depender de versão publicada): compara o commit
 * instalado com o do ramo, lista o que mudou e só usa o pacote "codigo-atual" quando ele já é do
 * commit mais novo.
 */
class UpdateByCommitTest extends TestCase
{
    private string $root;

    private UpdateService $updates;

    private string $old;

    private string $new;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        config(['omniflow.update_repo' => 'dono/repo', 'omniflow.update_branch' => 'main', 'omniflow.update_token' => null, 'omniflow.commit' => null]);
        $this->old = str_repeat('a', 40);
        $this->new = str_repeat('b', 40);
        $this->root = sys_get_temp_dir().'/of-commit-'.Str::random(6);
        mkdir($this->root, 0777, true);
        $this->updates = app(UpdateService::class);
        $this->updates->target = $this->root;
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->root));
        parent::tearDown();
    }

    private function fakeGithub(array $extra = []): void
    {
        Http::fake($extra + [
            'api.github.com/repos/dono/repo/commits/main' => Http::response([
                'sha' => $this->new, 'html_url' => 'https://github.com/dono/repo/commit/'.$this->new,
                'commit' => ['message' => "Corrige figurinhas\n\ndetalhes", 'committer' => ['date' => '2026-11-01T20:00:00Z'], 'author' => ['name' => 'Kaik']],
            ]),
            'api.github.com/repos/dono/repo/contents/config/app.php*' => Http::response("<?php return ['version' => '12.9.0'];"),
            'api.github.com/repos/dono/repo/compare/*' => Http::response([
                'status' => 'ahead', 'ahead_by' => 2, 'html_url' => 'https://github.com/dono/repo/compare/x',
                'commits' => [
                    ['sha' => str_repeat('c', 40), 'commit' => ['message' => 'Primeira', 'committer' => ['date' => '2026-11-01T19:00:00Z']]],
                    ['sha' => $this->new, 'commit' => ['message' => 'Corrige figurinhas', 'committer' => ['date' => '2026-11-01T20:00:00Z']]],
                ],
            ]),
            'api.github.com/repos/dono/repo/contents/infra/evolution-go/VERSION*' => Http::response("0.8.0\n"),
            'api.github.com/repos/evolution-foundation/evolution-go/commits/HEAD' => Http::response([
                'sha' => str_repeat('d', 40), 'html_url' => 'https://github.com/x', 'commit' => ['message' => 'fix: stickers', 'committer' => ['date' => '2026-11-01T18:00:00Z']],
            ]),
        ]);
    }

    public function test_detecta_codigo_novo_pelo_commit_mesmo_com_a_mesma_versao(): void
    {
        file_put_contents($this->root.'/COMMIT', $this->old."\n");
        $this->fakeGithub();

        $s = $this->updates->status(true);

        $this->assertTrue($s['available']);
        $this->assertSame('aaaaaaa', $s['current_commit']);
        $this->assertSame('bbbbbbb', $s['latest']['short']);
        $this->assertSame('12.9.0', $s['latest']['version']);
        $this->assertSame('Corrige figurinhas', $s['latest']['message']);
        $this->assertSame(2, $s['changes']['ahead_by']);
        $this->assertSame('Corrige figurinhas', $s['changes']['commits'][0]['message'], 'mais nova primeiro');
        $this->assertSame('0.8.0', $s['evolution']['repo_version']);
        $this->assertSame('ddddddd', $s['evolution']['official']['short']);
    }

    public function test_sem_novidade_quando_o_commit_e_o_mesmo(): void
    {
        file_put_contents($this->root.'/COMMIT', $this->new);
        $this->fakeGithub();

        $s = $this->updates->status(true);

        $this->assertFalse($s['available']);
        $this->assertNull($s['changes']);
    }

    public function test_le_o_commit_do_git_quando_nao_ha_arquivo_commit(): void
    {
        mkdir($this->root.'/.git/refs/heads', 0777, true);
        file_put_contents($this->root.'/.git/HEAD', "ref: refs/heads/main\n");
        file_put_contents($this->root.'/.git/refs/heads/main', $this->old."\n");

        $this->assertSame($this->old, $this->updates->currentCommit());

        unlink($this->root.'/.git/refs/heads/main');
        file_put_contents($this->root.'/.git/packed-refs', "# pack-refs\n{$this->new} refs/heads/main\n");
        $this->assertSame($this->new, $this->updates->currentCommit());
    }

    public function test_espera_o_pacote_do_codigo_novo_ficar_pronto(): void
    {
        $this->fakeGithub([
            'api.github.com/repos/dono/repo/releases/tags/codigo-atual' => Http::response([
                'tag_name' => 'codigo-atual', 'body' => "versao: 12.9.0\ncommit: {$this->old}\n",
                'assets' => [['name' => 'omniflow.zip', 'url' => 'https://api.github.com/a/1', 'browser_download_url' => 'https://github.com/a/omniflow.zip', 'size' => 10]],
            ]),
        ]);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('ainda está montando o pacote');
        $this->updates->download();
    }
}
