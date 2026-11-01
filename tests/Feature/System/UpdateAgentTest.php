<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\SystemUpdate;
use App\Services\System\UpdateAgent;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

/** Botões "Atualizar" (sistema e Evolution Go) viram pedidos para o agente do servidor. */
class UpdateAgentTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        File::deleteDirectory(storage_path('app/private/update-agent'));
    }

    protected function tearDown(): void
    {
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
        $res = app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution', 'source' => 'oficial']), $this->superAdmin());
        $this->assertTrue($res['started']);
        $this->assertSame('pending', $res['agent']['job']['state']);
        $this->assertFalse($res['agent']['agent_online']);

        // segundo clique enquanto o primeiro não terminou
        try {
            app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution']), $this->superAdmin());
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

    public function test_so_super_admin(): void
    {
        $v = new Viewer;
        $v->id = 'x';
        $this->expectException(FunctionException::class);
        app(SystemUpdate::class)->handle(Request::create('/', 'POST', ['action' => 'evolution']), $v);
    }
}
