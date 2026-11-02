<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Support\MediaStorage;
use App\Support\StickerMaker;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Figurinha convertida para WebP 512x512 (formato aceito pelo WhatsApp em todas as APIs). */
class StickerMakerTest extends TestCase
{
    private function image(int $w, int $h, string $type): string
    {
        $im = imagecreatetruecolor($w, $h);
        imagefill($im, 0, 0, imagecolorallocate($im, 200, 30, 30));
        ob_start();
        $type === 'gif' ? imagegif($im) : imagepng($im);
        imagedestroy($im);

        return (string) ob_get_clean();
    }

    public function test_converte_png_e_gif_em_webp_quadrado(): void
    {
        if (! function_exists('imagewebp')) {
            $this->markTestSkipped('GD sem WebP');
        }
        foreach (['png', 'gif'] as $type) {
            $webp = StickerMaker::convert($this->image(800, 300, $type));
            $this->assertNotNull($webp);
            $this->assertSame('RIFF', substr($webp, 0, 4));
            $this->assertSame('WEBP', substr($webp, 8, 4));
            [$w, $h] = getimagesizefromstring($webp);
            $this->assertSame([512, 512], [$w, $h]);
        }
        $this->assertNull(StickerMaker::convert('isto não é imagem'));
    }

    public function test_arquivo_do_servidor_vira_webp_e_e_reaproveitado(): void
    {
        if (! function_exists('imagewebp')) {
            $this->markTestSkipped('GD sem WebP');
        }
        config(['app.url' => 'https://omniflow.test']);
        Storage::fake('public');
        MediaStorage::disk()->put('ticket-media/t1/figurinhas/a.png', $this->image(100, 100, 'png'));

        // Endereço com outro host (ex.: acesso pelo IP) também é reconhecido como arquivo daqui
        $url = StickerMaker::prepare('http://10.0.0.5:8080/files/ticket-media/t1/figurinhas/a.png');

        $this->assertStringStartsWith('https://omniflow.test/files/ticket-media/figurinhas-webp/', $url);
        $this->assertStringEndsWith('.webp', $url);
        $this->assertSame($url, StickerMaker::prepare('https://omniflow.test/files/ticket-media/t1/figurinhas/a.png'));
        $this->assertCount(1, MediaStorage::disk()->allFiles('ticket-media/figurinhas-webp'));
    }
}
