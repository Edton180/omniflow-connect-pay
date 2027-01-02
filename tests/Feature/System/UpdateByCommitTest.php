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

    public function test_limite_da_api_do_github_nao_impede_ver_o_codigo_novo(): void
    {
        // Sem token o GitHub deixa só 60 consultas por hora na API: depois responde 403. O painel
        // passa a ler o commit pelo endereço do git (sem esse limite) e a atualização continua.
        file_put_contents($this->root.'/COMMIT', $this->old);
        Http::fake([
            'api.github.com/*' => Http::response(['message' => 'API rate limit exceeded for 1.2.3.4.'], 403, ['X-RateLimit-Remaining' => '0']),
            'github.com/dono/repo.git/info/refs*' => Http::response("001e# service=git-upload-pack\n0000"
                ."0155{$this->new} HEAD\0multi_ack side-band-64k\n003f{$this->new} refs/heads/main\n0000"),
            'raw.githubusercontent.com/dono/repo/*' => Http::response("<?php return ['version' => '12.16.0'];"),
            '*' => Http::response('', 404),
        ]);

        $s = $this->updates->status(true);

        $this->assertNull($s['error']);
        $this->assertTrue($s['available']);
        $this->assertSame($this->new, $s['latest']['sha']);
        $this->assertSame('12.16.0', $s['latest']['version']);
    }

    public function test_repositorio_privado_sem_token_explica_o_que_fazer(): void
    {
        Http::fake([
            'api.github.com/*' => Http::response(['message' => 'Not Found'], 404),
            'github.com/*' => Http::response('', 401),
            '*' => Http::response('', 404),
        ]);

        $s = $this->updates->status(true);

        $this->assertNull($s['latest']);
        $this->assertStringContainsString('privado', (string) $s['error']);
        $this->assertStringContainsString('token', (string) $s['error']);
    }

    public function test_token_vencido_no_env_nao_trava_repositorio_publico(): void
    {
        config(['omniflow.update_token' => 'ghp_vencido']);
        file_put_contents($this->root.'/COMMIT', $this->old);
        Http::fake(function ($request) {
            $auth = $request->header('Authorization')[0] ?? '';
            if (str_contains($request->url(), 'api.github.com') || $auth !== '') {
                return Http::response(['message' => 'Bad credentials'], 401);
            }
            if (str_contains($request->url(), '.git/info/refs')) {
                return Http::response("003f{$this->new} refs/heads/main\n0000");
            }

            return Http::response('', 404);
        });

        $s = $this->updates->status(true);

        $this->assertNull($s['error']);
        $this->assertSame($this->new, $s['latest']['sha']);
    }

    public function test_baixa_o_pacote_pelo_link_direto_quando_a_api_esta_no_limite(): void
    {
        $zip = str_repeat('Z', 2048);
        Http::fake([
            'api.github.com/*' => Http::response(['message' => 'API rate limit exceeded'], 403, ['X-RateLimit-Remaining' => '0']),
            'github.com/dono/repo/releases/download/codigo-atual/omniflow.zip.sha256' => Http::response(hash('sha256', $zip)."  omniflow.zip\n"),
            'github.com/dono/repo/releases/download/codigo-atual/omniflow.zip' => Http::response($zip),
            'github.com/dono/repo.git/info/refs*' => Http::response("003f{$this->new} refs/heads/main\n0000"),
            'raw.githubusercontent.com/*' => Http::response('', 404),
            '*' => Http::response('', 404),
        ]);
        config(['omniflow.update_asset' => 'omniflow.zip', 'omniflow.update_package_tag' => 'codigo-atual']);
        $this->updates->target = $this->root;

        $r = $this->updates->download();

        $this->assertFileExists($r['file']);
        $this->assertSame($zip, file_get_contents($r['file']));
        @unlink($r['file']);
    }

    public function test_recusa_pacote_sem_sha256_publicado(): void
    {
        Http::fake([
            'api.github.com/*' => Http::response(['message' => 'API rate limit exceeded'], 403, ['X-RateLimit-Remaining' => '0']),
            'github.com/dono/repo/releases/download/codigo-atual/omniflow.zip' => Http::response(str_repeat('Z', 2048)),
            'github.com/dono/repo.git/info/refs*' => Http::response("003f{$this->new} refs/heads/main\n0000"),
            '*' => Http::response('', 404),
        ]);
        config(['omniflow.update_asset' => 'omniflow.zip', 'omniflow.update_package_tag' => 'codigo-atual']);
        $this->updates->target = $this->root;

        $this->expectExceptionMessage('não está publicado');
        $this->updates->download();
    }

    private function bobConfig(array $extra = []): void
    {
        config($extra + ['whatsapp-bob.enabled' => false, 'whatsapp-bob.repo' => 'dono/bob', 'whatsapp-bob.branch' => 'main', 'whatsapp-bob.update_token' => null]);
    }

    public function test_bob_privada_sem_token_nao_diz_que_esta_em_dia(): void
    {
        $this->bobConfig();
        Http::fake([
            'api.github.com/*' => Http::response(['message' => 'Not Found'], 404),
            'github.com/dono/bob.git/info/refs*' => Http::response('', 401),
            '*' => Http::response('', 404),
        ]);

        $b = $this->updates->bobStatus(true);

        $this->assertNull($b['latest']);
        $this->assertFalse($b['update']);
        $this->assertStringContainsString('privado', (string) $b['error']);
        $this->assertStringContainsString('OMNIFLOW_UPDATE_TOKEN', (string) $b['error']);
    }

    public function test_bob_privada_usa_o_token_proprio_da_bob(): void
    {
        $this->bobConfig(['whatsapp-bob.update_token' => 'ghp_bob', 'omniflow.update_token' => 'ghp_omniflow']);
        Http::fake(function ($request) {
            if (($request->header('Authorization')[0] ?? '') !== 'Bearer ghp_bob') {
                return Http::response(['message' => 'Not Found'], 404);
            }

            return Http::response(['sha' => $this->new, 'html_url' => 'u', 'commit' => ['message' => 'Nova', 'committer' => ['date' => null]]]);
        });

        $b = $this->updates->bobStatus(true);

        $this->assertSame($this->new, $b['latest']['sha']);
        $this->assertSame('token', $b['access']);
        $this->assertNull($b['error']);
    }

    public function test_bob_publica_com_token_vencido_segue_sem_token(): void
    {
        $this->bobConfig(['omniflow.update_token' => 'ghp_vencido']);
        Http::fake(function ($request) {
            if (($request->header('Authorization')[0] ?? '') !== '') {
                return Http::response(['message' => 'Bad credentials'], 401);
            }

            return Http::response(['sha' => $this->new, 'html_url' => 'u', 'commit' => ['message' => 'Nova', 'committer' => ['date' => null]]]);
        });

        $b = $this->updates->bobStatus(true);

        $this->assertSame($this->new, $b['latest']['sha']);
        $this->assertSame('publico', $b['access']);
    }

    public function test_ramo_inexistente_e_explicado(): void
    {
        $this->bobConfig(['whatsapp-bob.branch' => 'producao']);
        Http::fake([
            'api.github.com/*' => Http::response(['message' => 'No commit found for SHA: producao'], 422),
            'github.com/dono/bob.git/info/refs*' => Http::response("003f{$this->new} refs/heads/main\n0000"),
            '*' => Http::response('', 404),
        ]);

        $b = $this->updates->bobStatus(true);

        $this->assertNull($b['latest']);
        $this->assertStringContainsString('ramo "producao"', (string) $b['error']);
    }

    public function test_token_com_aspas_e_texto_de_exemplo_sao_ignorados(): void
    {
        config(['omniflow.update_token' => ' "ghp_abc" ']);
        $this->assertSame('ghp_abc', $this->updates->token());
        config(['omniflow.update_token' => 'SEU_TOKEN']);
        $this->assertSame('', $this->updates->token());
        config(['whatsapp-bob.update_token' => null, 'omniflow.update_token' => 'ghp_x']);
        $this->assertSame('ghp_x', $this->updates->token('bob'));
    }
}
