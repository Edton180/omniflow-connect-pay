<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Services\System\UpdateService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Tests\TestCase;

/**
 * Atualização com o repositório público ou privado: o token do GitHub salvo no painel é conferido
 * antes de salvar, fica criptografado e vale no lugar do OMNIFLOW_UPDATE_TOKEN do .env.
 */
class GithubTokenTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'github_pat_11AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        config(['omniflow.update_repo' => 'dono/sistema', 'whatsapp-bob.repo' => 'dono/bob', 'omniflow.update_token' => null]);
    }

    /** Repositórios privados: sem token o git responde 401; com o token certo, 200. */
    private function fakePrivado(string $tokenCerto = self::TOKEN): void
    {
        Http::fake(function ($request) use ($tokenCerto) {
            if (str_contains($request->url(), '.git/info/refs')) {
                $auth = $request->header('Authorization')[0] ?? '';

                return $auth === 'Basic '.base64_encode('x-access-token:'.$tokenCerto)
                    ? Http::response("003f".str_repeat('b', 40)." refs/heads/main\n0000")
                    : Http::response('', 401);
            }

            return Http::response('', 404);
        });
    }

    public function test_repositorio_publico_funciona_sem_token(): void
    {
        Http::fake(['github.com/*' => Http::response("003f".str_repeat('b', 40)." refs/heads/main\n0000"), '*' => Http::response('', 404)]);

        $access = app(UpdateService::class)->access(true);

        $this->assertSame(['publico', 'publico'], array_column($access, 'state'));
        $this->assertTrue(collect($access)->every(fn ($a) => $a['ok']));
    }

    public function test_privado_sem_token_explica_o_que_fazer(): void
    {
        $this->fakePrivado();

        $access = app(UpdateService::class)->access(true);

        $this->assertSame('privado_sem_token', $access[0]['state']);
        $this->assertStringContainsString('salve um token', $access[0]['message']);
    }

    public function test_salva_token_conferido_e_ele_passa_a_valer(): void
    {
        $this->fakePrivado();
        config(['omniflow.update_token' => 'ghp_tokenvelhodoenvAAAAAAAAAAAAAAAAAAAAA']);
        $updates = app(UpdateService::class);

        $access = $updates->saveToken(self::TOKEN);

        $this->assertSame(['privado_ok', 'privado_ok'], array_column($access, 'state'));
        $this->assertSame(self::TOKEN, UpdateService::token()); // o do painel vale no lugar do .env
        $this->assertNotSame(self::TOKEN, DB::table('system_secrets')->where('secret_name', UpdateService::TOKEN_SECRET)->value('secret_value'));
        $this->artisan('omniflow:token-github')->expectsOutput(self::TOKEN)->assertSuccessful();

        $updates->saveToken('');
        $this->assertSame('ghp_tokenvelhodoenvAAAAAAAAAAAAAAAAAAAAA', UpdateService::token());
    }

    public function test_recusa_token_errado_sem_salvar(): void
    {
        $this->fakePrivado();
        $updates = app(UpdateService::class);

        try {
            $updates->saveToken('ghp_'.str_repeat('X', 36));
            $this->fail('deveria recusar');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('recusou este token', $e->getMessage());
        }
        $this->assertNull(UpdateService::panelToken());

        $this->expectException(RuntimeException::class);
        $updates->saveToken('minha senha');
    }
}
