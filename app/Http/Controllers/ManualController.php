<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Manual do sistema dentro do próprio sistema (/manual), a partir de docs/manual/README.md,
 * com as capturas de docs/screenshots. A Central de suporte aponta para as seções daqui.
 */
class ManualController extends Controller
{
    public function show(): Response
    {
        $file = base_path('docs/manual/README.md');
        abort_unless(is_file($file), 404);
        $html = Str::markdown((string) file_get_contents($file), ['html_input' => 'allow', 'allow_unsafe_links' => false]);

        // Imagens e links relativos do GitHub passam a apontar para o sistema
        $html = str_replace(['src="../screenshots/', '(../screenshots/'], ['src="/manual/imagens/', '(/manual/imagens/'], $html);
        $html = preg_replace('#href="\.\./([^"]+)"#', 'href="https://github.com/Edton180/omniflow-connect-pay/blob/main/docs/$1"', $html);
        // Âncoras iguais às do GitHub nos títulos
        $html = preg_replace_callback('#<h([1-4])>(.*?)</h\1>#s', fn ($m) => '<h'.$m[1].' id="'.self::slug(strip_tags($m[2])).'">'.$m[2].'</h'.$m[1].'>', $html);

        return response()->view('manual', ['content' => $html, 'name' => config('app.name', 'OmniFlow')]);
    }

    public function image(string $path): BinaryFileResponse
    {
        $root = realpath(base_path('docs/screenshots'));
        $file = $root ? realpath($root.'/'.$path) : false;
        abort_unless($file && str_starts_with($file, $root.DIRECTORY_SEPARATOR) && str_ends_with($file, '.png'), 404);

        return response()->file($file, ['Cache-Control' => 'public, max-age=86400']);
    }

    /** Imagens, vídeos e legendas dos tutoriais da Central de Suporte (docs/tutoriais/midia). */
    /**
     * Mesma mídia por /manual/midia?f=<caminho>. O endereço não termina em .mp4/.jpg, então nenhum
     * servidor na frente (Nginx, LiteSpeed, cache da hospedagem) tenta servir o arquivo do disco e dá 404.
     */
    public function tutorialMediaQuery(Request $request): BinaryFileResponse
    {
        $path = (string) $request->query('f', '');
        abort_unless(preg_match('#^[a-z0-9/-]+\.(png|jpg|mp4|vtt)$#', $path) === 1, 404);

        return $this->tutorialMedia($path);
    }

    public function tutorialMedia(string $path): BinaryFileResponse
    {
        $root = realpath(base_path('docs/tutoriais/midia'));
        $file = $root ? realpath($root.'/'.$path) : false;
        $types = ['png' => 'image/png', 'jpg' => 'image/jpeg', 'mp4' => 'video/mp4', 'vtt' => 'text/vtt; charset=utf-8'];
        $ext = $file ? strtolower(pathinfo($file, PATHINFO_EXTENSION)) : '';
        abort_unless($file && str_starts_with($file, $root.DIRECTORY_SEPARATOR) && isset($types[$ext]), 404);

        // BinaryFileResponse atende pedidos parciais (Range), que o navegador usa para avançar o vídeo
        return response()->file($file, ['Content-Type' => $types[$ext], 'Cache-Control' => 'public, max-age=86400']);
    }

    /** Mesmo formato das âncoras do GitHub: minúsculas, sem pontuação, espaços viram hífen. */
    public static function slug(string $text): string
    {
        $text = mb_strtolower(html_entity_decode(trim($text), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $text = preg_replace('/[^\p{L}\p{N}\s_-]/u', '', $text);

        return str_replace(' ', '-', $text);
    }
}
