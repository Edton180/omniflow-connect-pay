<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers;

use App\Services\Seo\PublicSeo;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** robots.txt e sitemap.xml, montados com o endereço por onde o sistema foi aberto. */
class SeoController extends Controller
{
    /** O que os buscadores não devem visitar: telas internas, API e arquivos enviados. */
    private const DISALLOW = [
        '/api/', '/files/', '/install', '/manager/', '/evolution-go/', '/whatsapp-bob/', '/admin/', '/tenant/', '/dashboard',
        '/setup', '/reset-password', '/force-logout', '/system-reset', '/emergency-reset', '/payment-required', '/manual-payment-proof',
    ];

    public function robots(Request $request): Response
    {
        $lines = ['User-agent: *', 'Allow: /'];
        foreach (self::DISALLOW as $path) {
            $lines[] = 'Disallow: '.$path;
        }
        $lines[] = '';
        $lines[] = 'Sitemap: '.$request->getSchemeAndHttpHost().'/sitemap.xml';

        return response(implode("\n", $lines)."\n", 200, ['Content-Type' => 'text/plain; charset=UTF-8', 'Cache-Control' => 'public, max-age=3600']);
    }

    public function sitemap(Request $request, PublicSeo $seo): Response
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'."\n".'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'."\n";
        foreach ($seo->sitemap($request->getSchemeAndHttpHost()) as $url) {
            $xml .= '  <url><loc>'.htmlspecialchars($url['loc'], ENT_XML1 | ENT_QUOTES, 'UTF-8').'</loc>'
                .($url['lastmod'] ? '<lastmod>'.$url['lastmod'].'</lastmod>' : '')
                .'<priority>'.$url['priority'].'</priority></url>'."\n";
        }

        return response($xml.'</urlset>'."\n", 200, ['Content-Type' => 'application/xml; charset=UTF-8', 'Cache-Control' => 'public, max-age=3600']);
    }
}
