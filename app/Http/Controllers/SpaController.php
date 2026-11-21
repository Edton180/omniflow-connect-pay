<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers;

use App\Services\Seo\PublicSeo;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Entrega a interface (React compilada em public/build) para qualquer rota de tela, já com o
 * título, a descrição e os dados de SEO da página pedida (ver PublicSeo).
 */
class SpaController extends Controller
{
    public function __invoke(Request $request, PublicSeo $seo): Response
    {
        $index = public_path('build/index.html');
        if (! is_file($index)) {
            return response(
                '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>OmniFlow</title><body style="font-family:sans-serif;padding:40px">'.
                '<h1>Interface não compilada</h1><p>Rode <code>npm ci && npm run build</code> na pasta do OmniFlow.</p></body>',
                503
            );
        }

        $page = $seo->forRequest($request);
        $headers = [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-cache, no-store, must-revalidate',
        ];
        if (! $page['index']) {
            $headers['X-Robots-Tag'] = 'noindex, nofollow';
        }

        return response(self::render((string) file_get_contents($index), $page), 200, $headers);
    }

    /** Troca as marcações de SEO do index.html pelas da página pedida. */
    public static function render(string $html, array $page): string
    {
        $e = fn (?string $v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

        // Sai o que o index.html traz de padrão, para não ficar em dobro
        $html = (string) preg_replace('#<title>.*?</title>\s*#is', '', $html, 1);
        $html = (string) preg_replace('#<meta\s+(?:name|property)="(?:description|robots|og:[a-z:_]+|twitter:[a-z:_]+)"[^>]*>\s*#i', '', $html);
        $html = (string) preg_replace('#<link\s+rel="canonical"[^>]*>\s*#i', '', $html);

        $tags = [
            '<title>'.$e($page['title']).'</title>',
            '<meta name="description" content="'.$e($page['description']).'">',
            '<meta name="robots" content="'.($page['index'] ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, nofollow').'">',
        ];
        if ($page['canonical']) {
            $tags[] = '<link rel="canonical" href="'.$e($page['canonical']).'">';
            $tags[] = '<meta property="og:url" content="'.$e($page['canonical']).'">';
        }
        array_push($tags,
            '<meta property="og:type" content="'.$e($page['type']).'">',
            '<meta property="og:site_name" content="'.$e($page['site']).'">',
            '<meta property="og:locale" content="pt_BR">',
            '<meta property="og:title" content="'.$e($page['title']).'">',
            '<meta property="og:description" content="'.$e($page['description']).'">',
            '<meta property="og:image" content="'.$e($page['image']).'">',
            '<meta name="twitter:card" content="summary">',
            '<meta name="twitter:title" content="'.$e($page['title']).'">',
            '<meta name="twitter:description" content="'.$e($page['description']).'">',
            '<meta name="twitter:image" content="'.$e($page['image']).'">',
        );
        foreach ($page['jsonld'] as $data) {
            // JSON_HEX_TAG impede que um texto com "</script>" feche a marcação
            $tags[] = '<script type="application/ld+json">'.json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP).'</script>';
        }
        $head = "    ".implode("\n    ", $tags)."\n  ";
        $pos = stripos($html, '</head>');
        $html = $pos === false ? $html : substr($html, 0, $pos).$head.substr($html, $pos);

        // Resumo do conteúdo dentro de #root: o React troca por cima ao abrir; buscadores e prévias leem
        if ($page['body'] !== '') {
            $html = (string) preg_replace('#<div id="root">\s*</div>#', '<div id="root"><div data-seo-resumo>'.str_replace(['\\', '$'], ['\\\\', '\\$'], $page['body']).'</div></div>', $html, 1);
        }

        return $html;
    }
}
