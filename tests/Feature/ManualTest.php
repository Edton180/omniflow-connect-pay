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

    /** Vídeos, legendas e imagens dos tutoriais da Central de Suporte; nada fora da pasta de mídia. */
    public function test_midia_dos_tutoriais(): void
    {
        $video = collect(glob(base_path('docs/tutoriais/midia/*/*.mp4')))->first();
        $this->assertNotNull($video, 'Nenhum vídeo de tutorial em docs/tutoriais/midia');
        $base = substr($video, strlen(base_path('docs/tutoriais/midia/')), -4);

        $this->get("/manual/tutoriais/{$base}.mp4")->assertOk()->assertHeader('Content-Type', 'video/mp4');
        $this->get("/manual/tutoriais/{$base}.vtt")->assertOk()->assertHeader('Content-Type', 'text/vtt; charset=utf-8');
        $this->get("/manual/tutoriais/{$base}.jpg")->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->get('/manual/tutoriais/nao-existe.mp4')->assertNotFound();
        $this->get('/manual/tutoriais/../../.env.vtt')->assertNotFound();

        // Endereço sem extensão no caminho (o que a Central de Suporte usa)
        $this->get("/manual/midia?f={$base}.mp4")->assertOk()->assertHeader('Content-Type', 'video/mp4');
        $this->get("/manual/midia?f={$base}.jpg")->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->get('/manual/midia?f=../../.env.vtt')->assertNotFound();
        $this->get('/manual/midia?f=nao-existe.mp4')->assertNotFound();
        $this->get('/manual/midia')->assertNotFound();
    }
}
