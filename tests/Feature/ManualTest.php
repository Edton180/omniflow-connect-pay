<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature;

use App\Http\Controllers\ManualController;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** O manual abre dentro do sistema e cada tutorial da Central de suporte aponta para uma seção que existe. */
class ManualTest extends TestCase
{
    use RefreshDatabase;

    public function test_manual_abre_com_imagens_e_ancoras_dos_tutoriais(): void
    {
        $this->seed();
        $html = $this->get('/manual')->assertOk()->assertSee('Manual do sistema')->getContent();
        $this->assertStringContainsString('src="/manual/imagens/barra-lateral/', $html);

        $urls = DB::table('help_resources')->pluck('url');
        $this->assertNotEmpty($urls);
        foreach ($urls as $url) {
            $this->assertStringStartsWith('/manual#', $url);
            $this->assertStringContainsString('id="'.substr($url, 8).'"', $html, "Seção inexistente: {$url}");
        }
        $this->assertSame('crm--kanban', ManualController::slug('CRM / Kanban'));
        $this->get('/manual/imagens/nao-existe.png')->assertNotFound();
    }
}
