<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\SystemUpdate;
use App\Services\System\UpdateAgent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

/** Botões "Atualizar" (sistema e Evolution Go) viram pedidos para o agente do servidor. */
class UpdateAgentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        File::deleteDirectory(storage_path('app/private/update-agent'));
        DB::table('users')->insert(['id' => 'sa-1', 'name' => 'Dona', 'email' => 'dona@exemplo.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    protected function tearDown(): void
    {
        RateLimiter::clear('system-update-senha:sa-1');
        File::deleteDirectory(storage_path('app/private/update-agent'));
        parent::tearDown();
    }

    private function superAdmin(): Viewer
    {
        $v = new Viewer;
        $v->id = 'sa-1';
        $v->isSuperAdmin = true;

        return $v;
    }

    public function test_pedido_da_evolution_vai_para_o_agente(): void
    {
        $res = app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution', 'source' => 'oficial', 'password' => 'senha12345']), $this->superAdmin());
        $this->assertTrue($res['started']);
        $this->assertSame('pending', $res['agent']['job']['state']);
        $this->assertFalse($res['agent']['agent_online']);

        // agente fora do ar: um clique novo substitui o pedido parado (não fica 1 hora travado)
        $res2 = app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution', 'source' => 'oficial', 'password' => 'senha12345']), $this->superAdmin());
        $this->assertTrue($res2['started']);

        // agente no ar: segundo clique enquanto o primeiro não terminou é recusado
        app(UpdateAgent::class)->ping();
        try {
            app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution', 'password' => 'senha12345']), $this->superAdmin());
            $this->fail('Deveria recusar um segundo pedido');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('andamento', $e->getMessage());
        }

        // agente pega o pedido, fica online e informa o fim
        $agent = app(UpdateAgent::class);
        $req = $agent->takePending();
        $this->assertSame('evolution', $req['target']);
        $this->assertSame('oficial', $req['source']);
        $this->assertNull($agent->takePending());
        $this->assertTrue($agent->online());
        $agent->report('done', 'Evolution Go atualizada.');
        $this->assertSame('done', $agent->status()['job']['state']);

        $this->artisan('omniflow:atualizacao', ['--status' => 'error', '--mensagem' => 'falhou'])->assertSuccessful();
        $this->assertSame('error', $agent->status()['job']['state']);
    }

    public function test_execucao_interrompida_nao_trava_o_painel(): void
    {
        $agent = app(UpdateAgent::class);
        $agent->request('sistema', 'omniflow', 'sa-1');
        $this->assertSame('sistema', $agent->takePending()['target']);
        $this->assertSame('running', $agent->status()['job']['state']);

        // o agente morreu no meio; a próxima volta dele encerra o pedido com erro explicado
        $this->assertNull($agent->takePending());
        $job = $agent->status()['job'];
        $this->assertSame('error', $job['state']);
        $this->assertStringContainsString('interrompida', $job['message']);

        // e o botão volta a funcionar na hora
        $this->assertSame('sistema', $agent->request('sistema', 'omniflow', 'sa-1')['target']);
    }

    public function test_pedido_e_estado_pelo_terminal(): void
    {
        $this->artisan('omniflow:atualizacao', ['--pedir' => 'sistema'])->assertSuccessful();
        $this->assertSame('pending', app(UpdateAgent::class)->status()['job']['state']);
        $this->artisan('omniflow:atualizacao', ['--estado' => true])->expectsOutputToContain('"state":"pending"')->assertSuccessful();
        $this->artisan('omniflow:atualizacao', ['--pedir' => 'outra'])->assertFailed();
    }

    public function test_comando_do_servidor_usa_a_pasta_de_verdade(): void
    {
        config(['omniflow.host_root' => '/root/omniflow']);
        $this->assertSame('sudo bash /root/omniflow/scripts/atualizador.sh --instalar-cron', app(UpdateAgent::class)->status()['agent_install']);
        config(['omniflow.host_root' => null]);
        $this->assertStringEndsWith('/scripts/atualizador.sh --instalar-cron', app(UpdateAgent::class)->status()['agent_install']);
    }

    public function test_pedido_parado_nao_deixa_o_botao_desligado(): void
    {
        $agent = app(UpdateAgent::class);
        $agent->request('sistema', 'omniflow', 'sa-1');
        $this->assertSame('pending', $agent->status()['job']['state']);

        // agente fora do ar há mais de 2 minutos: o painel mostra o motivo em vez de "atualizando"
        $file = storage_path('app/private/update-agent/status.json');
        $job = json_decode(file_get_contents($file), true);
        $job['updated_at'] = now()->subMinutes(10)->toIso8601String();
        file_put_contents($file, json_encode($job));
        $st = $agent->status()['job'];
        $this->assertSame('error', $st['state']);
        $this->assertStringContainsString('não está respondendo', $st['message']);

        // execução "em andamento" há mais de 1 hora também
        $job['state'] = 'running';
        $job['updated_at'] = now()->subHours(3)->toIso8601String();
        file_put_contents($file, json_encode($job));
        $this->assertSame('error', $agent->status()['job']['state']);
    }

    public function test_progresso_sem_processo_nao_fica_atualizando(): void
    {
        $updates = app(\App\Services\System\UpdateService::class);
        @unlink(storage_path('app/private/update/lock'));
        $updates->step('Baixando', 10);
        $this->assertSame('running', $updates->progress()['state']);
        $f = $updates->dir().'/progress.json';
        $p = json_decode(file_get_contents($f), true);
        $p['at'] = now()->subMinutes(20)->toIso8601String();
        file_put_contents($f, json_encode($p));
        $this->assertSame('error', $updates->progress()['state']);
        @unlink($f);
    }

    public function test_so_super_admin(): void
    {
        $v = new Viewer;
        $v->id = 'x';
        $this->expectException(FunctionException::class);
        app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution']), $v);
    }

    public function test_atualizar_exige_a_senha_e_trava_depois_de_5_erros(): void
    {
        $pedir = function (string $senha): int {
            try {
                app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution', 'password' => $senha]), $this->superAdmin());
            } catch (FunctionException $e) {
                return $e->status;
            }

            return 200;
        };
        for ($i = 0; $i < 5; $i++) {
            $this->assertSame(403, $pedir($i ? 'errada' : ''));
        }
        $this->assertSame(429, $pedir('senha12345'));
        $this->assertNull(app(UpdateAgent::class)->status()['job']);
    }
}
