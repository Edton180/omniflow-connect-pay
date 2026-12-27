<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Http\Controllers\SpaController;
use App\Services\Seo\PublicSeo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * SEO das páginas públicas: o que o Google recebe do servidor em cada endereço, o que fica fora
 * da busca, o robots.txt e o sitemap.xml.
 */
class SeoTest extends TestCase
{
    use RefreshDatabase;

    private function seo(string $path): array
    {
        return app(PublicSeo::class)->forRequest(Request::create('https://atende.exemplo.com.br/'.ltrim($path, '/')));
    }

    public function test_pagina_inicial_tem_titulo_descricao_canonico_e_dados_estruturados(): void
    {
        DB::table('landing_page_settings')->insert([
            'id' => (string) Str::uuid(),
            'hero_title' => 'OmniFlow',
            'hero_subtitle' => 'Atendimento em um só lugar',
            'meta_description' => 'Atenda pelo WhatsApp, Instagram e Telegram em um só lugar.',
            'feature_1_title' => 'Multi-Canal',
            'feature_1_description' => 'WhatsApp, Telegram e Instagram',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $page = $this->seo('/');
        $this->assertSame('OmniFlow - Atendimento em um só lugar', $page['title']);
        $this->assertSame('Atenda pelo WhatsApp, Instagram e Telegram em um só lugar.', $page['description']);
        $this->assertSame('https://atende.exemplo.com.br/', $page['canonical']);
        $this->assertTrue($page['index']);
        $this->assertStringContainsString('Multi-Canal', $page['body']);
        $this->assertNotEmpty($page['jsonld']);
        $tipos = array_column($page['jsonld'][0]['@graph'], '@type');
        $this->assertSame(['Organization', 'WebSite', 'SoftwareApplication'], $tipos);
    }

    public function test_site_mostra_todas_as_funcoes_e_perguntas_editaveis(): void
    {
        // Sem nada salvo no Editor: usa a lista padrão de funções e perguntas do sistema
        $page = $this->seo('/');
        $this->assertStringContainsString('Segurança do Trabalho', $page['body']);
        $this->assertStringContainsString('PDV, estoque e nota fiscal', $page['body']);
        $this->assertContains('FAQPage', array_column($page['jsonld'], '@type'));

        // Editado no Editor: a lista salva troca a padrão; seção oculta sai da página
        DB::table('landing_page_settings')->insert([
            'id' => (string) Str::uuid(),
            'hero_title' => 'Minha Marca',
            'modules' => json_encode([['icon' => 'Bot', 'title' => 'Robô da Loja', 'description' => 'Vende sozinho', 'items' => ['24 horas']]]),
            'sections' => json_encode(['faq' => false]),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $page = $this->seo('/');
        $this->assertStringContainsString('Robô da Loja', $page['body']);
        $this->assertStringNotContainsString('Segurança do Trabalho', $page['body']);
        $this->assertNotContains('FAQPage', array_column($page['jsonld'], '@type'));
        $this->assertContains('Robô da Loja', $page['jsonld'][0]['@graph'][2]['featureList']);
    }

    public function test_cadastro_entra_na_busca_e_telas_internas_ficam_fora(): void
    {
        $signup = $this->seo('/signup');
        $this->assertTrue($signup['index']);
        $this->assertSame('https://atende.exemplo.com.br/signup', $signup['canonical']);
        $this->assertStringContainsString('Criar conta', $signup['title']);

        foreach (['/dashboard', '/view-tickets', '/admin/users', '/tenant/settings', '/crm'] as $interna) {
            $page = $this->seo($interna);
            $this->assertFalse($page['index'], "Deveria ficar fora da busca: {$interna}");
            $this->assertNull($page['canonical']);
        }
    }

    public function test_html_entregue_leva_as_marcacoes_e_o_resumo_do_conteudo(): void
    {
        $html = SpaController::render(
            '<!doctype html><html lang="pt-BR"><head><title>Antigo</title>'.
            '<meta name="description" content="antiga"><meta property="og:title" content="antigo">'.
            '</head><body><div id="root"></div></body></html>',
            [
                'title' => 'Página & teste', 'description' => 'Descrição "boa"', 'canonical' => 'https://exemplo.com.br/x',
                'index' => true, 'image' => 'https://exemplo.com.br/i.png', 'site' => 'OmniFlow', 'type' => 'website',
                'jsonld' => [['@type' => 'Article', 'headline' => 'Fim </script> aqui']], 'body' => '<h1>Olá $1 \ fim</h1>',
            ]
        );

        $this->assertSame(1, substr_count($html, '<title>'));
        $this->assertStringContainsString('<title>Página &amp; teste</title>', $html);
        $this->assertSame(1, substr_count($html, 'name="description"'));
        $this->assertSame(1, substr_count($html, 'property="og:title"'));
        $this->assertStringContainsString('<link rel="canonical" href="https://exemplo.com.br/x">', $html);
        $this->assertStringContainsString('index, follow', $html);
        $this->assertStringNotContainsString('</script> aqui', $html);
        $this->assertStringContainsString('<h1>Olá $1 \ fim</h1>', $html);

        $interna = SpaController::render('<html><head><title>x</title></head><body><div id="root"></div></body></html>', [
            'title' => 'Painel', 'description' => '', 'canonical' => null, 'index' => false, 'image' => '',
            'site' => 'OmniFlow', 'type' => 'website', 'jsonld' => [], 'body' => '',
        ]);
        $this->assertStringContainsString('noindex, nofollow', $interna);
        $this->assertStringNotContainsString('rel="canonical"', $interna);
    }

    public function test_robots_e_sitemap_usam_o_endereco_de_acesso(): void
    {
        $robots = $this->get('https://atende.exemplo.com.br/robots.txt')->assertOk()->getContent();
        $this->assertStringContainsString('Sitemap: https://atende.exemplo.com.br/sitemap.xml', $robots);
        $this->assertStringContainsString('Disallow: /api/', $robots);
        $this->assertStringContainsString('Disallow: /admin/', $robots);

        $xml = $this->get('https://atende.exemplo.com.br/sitemap.xml')->assertOk()
            ->assertHeader('Content-Type', 'application/xml; charset=UTF-8')->getContent();
        $this->assertStringContainsString('<loc>https://atende.exemplo.com.br/</loc>', $xml);
        $this->assertStringContainsString('<loc>https://atende.exemplo.com.br/signup</loc>', $xml);
        $this->assertNotFalse(simplexml_load_string($xml));
    }

    public function test_central_de_ajuda_publica_tem_artigo_na_busca_e_sitemap(): void
    {
        $tenant = (string) Str::uuid();
        DB::table('tenants')->insert([
            'id' => $tenant, 'name' => 'Loja Exemplo', 'slug' => 'loja-exemplo', 'is_active' => true,
            'help_center_enabled' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('help_articles')->insert([
            'id' => (string) Str::uuid(), 'tenant_id' => $tenant, 'title' => 'Como pedir segunda via',
            'slug' => 'segunda-via', 'category' => 'Financeiro', 'summary' => 'Peça a segunda via do boleto em um minuto.',
            'body' => '# Passo a passo', 'is_published' => true, 'position' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);

        $centro = $this->seo('/ajuda/loja-exemplo');
        $this->assertTrue($centro['index']);
        $this->assertStringContainsString('Como pedir segunda via', $centro['body']);

        $artigo = $this->seo('/ajuda/loja-exemplo/segunda-via');
        $this->assertSame('Como pedir segunda via | Loja Exemplo', $artigo['title']);
        $this->assertSame('Peça a segunda via do boleto em um minuto.', $artigo['description']);
        $this->assertSame('https://atende.exemplo.com.br/ajuda/loja-exemplo/segunda-via', $artigo['canonical']);
        $this->assertSame(['Article', 'BreadcrumbList'], array_column($artigo['jsonld'], '@type'));

        // Empresa sem central ligada, artigo não publicado e empresa inexistente ficam fora
        DB::table('tenants')->where('id', $tenant)->update(['help_center_enabled' => false]);
        $this->assertFalse($this->seo('/ajuda/loja-exemplo')['index']);
        $this->assertFalse($this->seo('/ajuda/nao-existe')['index']);

        DB::table('tenants')->where('id', $tenant)->update(['help_center_enabled' => true]);
        $xml = $this->get('https://atende.exemplo.com.br/sitemap.xml')->getContent();
        $this->assertStringContainsString('<loc>https://atende.exemplo.com.br/ajuda/loja-exemplo/segunda-via</loc>', $xml);
    }
}
