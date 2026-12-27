<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Seo;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * SEO das páginas públicas. A interface é React (o HTML chega vazio e o navegador monta a tela),
 * então o Google e as prévias de link (WhatsApp, Facebook, LinkedIn) só enxergam o que vier pronto
 * do servidor. Aqui sai, para cada endereço: título, descrição, endereço canônico, se pode ou não
 * aparecer na busca, dados estruturados (schema.org) e um resumo do conteúdo em HTML.
 *
 * Aparecem na busca: página inicial, cadastro, entrar, manual e centrais de ajuda públicas.
 * Todo o resto (painel, atendimentos, administração) fica fora.
 */
class PublicSeo
{
    /** Telas públicas que podem aparecer no Google (além da inicial e das centrais de ajuda). */
    private const PUBLIC_PAGES = [
        'signup' => ['Criar conta', 'Crie sua conta e comece a atender seus clientes pelo WhatsApp, Instagram, Facebook e Telegram em um só lugar.'],
        'auth' => ['Entrar', 'Acesse sua conta para atender clientes, acompanhar conversas e gerenciar sua equipe.'],
        'gerador-de-link-whatsapp' => ['Gerador de link do WhatsApp grátis', 'Crie grátis um link wa.me do WhatsApp com mensagem pronta e QR Code para o seu site, Instagram, anúncios e cartão de visita.'],
        'status' => ['Status do sistema', 'Situação de cada módulo em tempo real: painel, canais de WhatsApp, disparos, agentes de IA, pagamentos e API.'],
    ];

    /**
     * @return array{title:string,description:string,canonical:?string,index:bool,image:string,site:string,type:string,jsonld:array<int,array<string,mixed>>,body:string}
     */
    public function forRequest(Request $request): array
    {
        $base = $request->getSchemeAndHttpHost();
        $path = trim($request->path(), '/');
        $landing = $this->landing();
        $site = $this->siteName($landing);
        $image = $this->absolute($base, $landing['og_image_url'] ?? null) ?: $base.'/icon-512.png';

        $page = [
            'title' => $site, 'description' => $this->landingDescription($landing), 'canonical' => null,
            'index' => false, 'image' => $image, 'site' => $site, 'type' => 'website', 'jsonld' => [], 'body' => '',
        ];

        if ($path === '') {
            return $this->home($page, $base, $landing);
        }
        if (isset(self::PUBLIC_PAGES[$path])) {
            [$label, $description] = self::PUBLIC_PAGES[$path];
            $page['title'] = $label.' | '.$site;
            $page['description'] = $description;
            $page['canonical'] = $base.'/'.$path;
            $page['index'] = true;
            $page['body'] = '<h1>'.e($label.' - '.$site).'</h1><p>'.e($description).'</p><p><a href="/">'.e($site).'</a></p>';
            if ($path === 'gerador-de-link-whatsapp') {
                $faq = [
                    ['O que é o link do WhatsApp?', 'É um endereço wa.me que abre a conversa com o seu número no WhatsApp, já com a mensagem escrita, sem o cliente salvar o contato.'],
                    ['O gerador é grátis?', 'Sim. Digite o número com DDD, escreva a mensagem e copie o link ou baixe o QR Code. Não precisa de cadastro.'],
                    ['Onde usar o link?', 'Na bio do Instagram, no site, em anúncios, no e-mail, no cartão de visita (pelo QR Code) e em qualquer botão de contato.'],
                ];
                $page['jsonld'][] = ['@context' => 'https://schema.org', '@type' => 'WebApplication', 'name' => $label, 'url' => $page['canonical'],
                    'applicationCategory' => 'BusinessApplication', 'operatingSystem' => 'Web', 'inLanguage' => 'pt-BR',
                    'offers' => ['@type' => 'Offer', 'price' => '0', 'priceCurrency' => 'BRL'], 'description' => $description];
                $page['jsonld'][] = ['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => array_map(fn ($q) => [
                    '@type' => 'Question', 'name' => $q[0], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $q[1]]], $faq)];
                $page['body'] .= implode('', array_map(fn ($q) => '<h2>'.e($q[0]).'</h2><p>'.e($q[1]).'</p>', $faq));
            }

            return $page;
        }
        if (preg_match('#^ajuda/([a-z0-9-]{1,100})(?:/([^/]{1,200}))?$#', $path, $m)) {
            return $this->helpCenter($page, $base, $m[1], $m[2] ?? null) ?? $page;
        }

        return $page;
    }

    /** Endereços que entram no sitemap.xml. @return array<int,array{loc:string,lastmod:?string,priority:string}> */
    public function sitemap(string $base): array
    {
        $landing = $this->landing();
        $urls = [
            ['loc' => $base.'/', 'lastmod' => $this->date($landing['updated_at'] ?? null), 'priority' => '1.0'],
            ['loc' => $base.'/signup', 'lastmod' => null, 'priority' => '0.8'],
            ['loc' => $base.'/auth', 'lastmod' => null, 'priority' => '0.3'],
            ['loc' => $base.'/gerador-de-link-whatsapp', 'lastmod' => null, 'priority' => '0.7'],
            ['loc' => $base.'/status', 'lastmod' => null, 'priority' => '0.3'],
        ];
        if (is_file(base_path('docs/manual/README.md'))) {
            $urls[] = ['loc' => $base.'/manual', 'lastmod' => date('Y-m-d', (int) filemtime(base_path('docs/manual/README.md'))), 'priority' => '0.6'];
        }
        try {
            $tenants = DB::table('tenants')->where('is_active', true)->where('help_center_enabled', true)->limit(2000)->pluck('slug', 'id');
            if ($tenants->isNotEmpty()) {
                $articles = DB::table('help_articles')->whereIn('tenant_id', $tenants->keys())->where('is_published', true)
                    ->orderBy('tenant_id')->orderBy('position')->limit(20000)->get(['tenant_id', 'slug', 'updated_at']);
                foreach ($articles->groupBy('tenant_id') as $tenantId => $rows) {
                    $slug = $tenants[$tenantId];
                    $urls[] = ['loc' => $base.'/ajuda/'.$slug, 'lastmod' => $this->date($rows->max('updated_at')), 'priority' => '0.5'];
                    foreach ($rows as $row) {
                        $urls[] = ['loc' => $base.'/ajuda/'.$slug.'/'.rawurlencode($row->slug), 'lastmod' => $this->date($row->updated_at), 'priority' => '0.5'];
                    }
                }
            }
        } catch (\Throwable) {
            // Banco ainda não instalado: o sitemap sai só com as páginas fixas
        }

        return $urls;
    }

    private function home(array $page, string $base, array $landing): array
    {
        $site = $page['site'];
        $subtitle = trim((string) ($landing['hero_subtitle'] ?? '')) ?: 'Atendimento por WhatsApp, Instagram, Facebook e Telegram em um só lugar';
        $page['title'] = Str::limit($site.' - '.$subtitle, 65, '');
        $page['canonical'] = $base.'/';
        $page['index'] = true;

        $features = [];
        foreach ([1, 2, 3, 4] as $i) {
            if (! empty($landing["feature_{$i}_title"])) {
                $features[] = [$landing["feature_{$i}_title"], (string) ($landing["feature_{$i}_description"] ?? '')];
            }
        }
        $benefits = [];
        foreach ([1, 2, 3, 4] as $i) {
            if (! empty($landing["benefit_{$i}_title"])) {
                $benefits[] = [$landing["benefit_{$i}_title"], (string) ($landing["benefit_{$i}_description"] ?? '')];
            }
        }
        if (! $features) {
            $features = [
                ['Multi-Canal', 'WhatsApp, Telegram, Instagram e mais em um só lugar'],
                ['CRM Integrado', 'Gerencie leads e contatos de forma inteligente'],
                ['Automação com IA', 'Chatbots inteligentes e respostas automáticas'],
                ['Relatórios', 'Indicadores em tempo real para decidir melhor'],
            ];
        }

        [$modules, $faq] = $this->siteContent($landing);

        $logo = $this->absolute($base, $landing['logo_url'] ?? null) ?: $base.'/icon-512.png';
        $sameAs = array_values(array_filter(array_map(
            fn ($k) => filter_var($landing[$k] ?? '', FILTER_VALIDATE_URL) ?: null,
            ['social_twitter_url', 'social_linkedin_url', 'social_github_url']
        )));
        $org = ['@type' => 'Organization', '@id' => $base.'/#organizacao', 'name' => $site, 'url' => $base.'/', 'logo' => $logo];
        if ($sameAs) {
            $org['sameAs'] = $sameAs;
        }
        $app = [
            '@type' => 'SoftwareApplication', '@id' => $base.'/#sistema', 'name' => $site, 'url' => $base.'/',
            'description' => $page['description'], 'applicationCategory' => 'BusinessApplication', 'operatingSystem' => 'Web',
            'inLanguage' => 'pt-BR', 'image' => $page['image'], 'publisher' => ['@id' => $base.'/#organizacao'],
            'featureList' => array_values(array_unique(array_merge(array_map(fn ($f) => $f[0], $features), array_column($modules, 'title')))),
        ];
        $page['jsonld'][] = ['@context' => 'https://schema.org', '@graph' => [
            $org,
            ['@type' => 'WebSite', '@id' => $base.'/#site', 'name' => $site, 'url' => $base.'/', 'inLanguage' => 'pt-BR', 'publisher' => ['@id' => $base.'/#organizacao']],
            $app,
        ]];

        $html = '<h1>'.e($site).'</h1><p>'.e($subtitle).'</p><p>'.e($page['description']).'</p>';
        $html .= '<h2>Recursos</h2><ul>'.implode('', array_map(fn ($f) => '<li><strong>'.e($f[0]).'</strong>: '.e($f[1]).'</li>', $features)).'</ul>';
        $html .= $modules ? '<h2>Todas as funções</h2>' : '';
        foreach ($modules as $m) {
            $html .= '<h3>'.e($m['title']).'</h3><p>'.e($m['description']).'</p>';
            if ($m['items']) {
                $html .= '<ul>'.implode('', array_map(fn ($i) => '<li>'.e($i).'</li>', $m['items'])).'</ul>';
            }
        }
        if ($faq) {
            $page['jsonld'][] = ['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => array_map(fn ($q) => [
                '@type' => 'Question', 'name' => $q['question'], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $q['answer']]], $faq)];
            $html .= '<h2>Perguntas frequentes</h2>'.implode('', array_map(fn ($q) => '<h3>'.e($q['question']).'</h3><p>'.e($q['answer']).'</p>', $faq));
        }
        if ($benefits) {
            $html .= '<h2>Vantagens</h2><ul>'.implode('', array_map(fn ($f) => '<li><strong>'.e($f[0]).'</strong>: '.e($f[1]).'</li>', $benefits)).'</ul>';
        }
        $page['body'] = $html.'<p><a href="/signup">Criar conta</a> · <a href="/auth">Entrar</a></p>';

        return $page;
    }

    private function helpCenter(array $page, string $base, string $tenantSlug, ?string $articleSlug): ?array
    {
        try {
            $tenant = DB::table('tenants')->where('slug', $tenantSlug)->where('is_active', true)->where('help_center_enabled', true)
                ->first(['id', 'name', 'slug', 'logo_url', 'help_center_title']);
            if (! $tenant) {
                return null;
            }
            $center = $tenant->help_center_title ?: 'Central de ajuda de '.$tenant->name;
            $home = $base.'/ajuda/'.$tenant->slug;
            $page['site'] = $tenant->name;
            $page['image'] = $this->absolute($base, $tenant->logo_url) ?: $page['image'];

            if ($articleSlug === null) {
                $articles = DB::table('help_articles')->where('tenant_id', $tenant->id)->where('is_published', true)
                    ->orderBy('category')->orderBy('position')->orderBy('title')->limit(200)->get(['title', 'slug', 'summary']);
                $page['title'] = Str::limit($center, 65, '');
                $page['description'] = 'Tire suas dúvidas na central de ajuda de '.$tenant->name.': tutoriais e respostas para as perguntas mais comuns.';
                $page['canonical'] = $home;
                $page['index'] = $articles->isNotEmpty();
                $page['body'] = '<h1>'.e($center).'</h1><ul>'.$articles->map(fn ($a) => '<li><a href="/ajuda/'.e($tenant->slug).'/'.e(rawurlencode($a->slug)).'">'
                    .e($a->title).'</a>'.($a->summary ? ': '.e($a->summary) : '').'</li>')->implode('').'</ul>';

                return $page;
            }

            $article = DB::table('help_articles')->where('tenant_id', $tenant->id)->where('slug', $articleSlug)->where('is_published', true)
                ->first(['title', 'slug', 'category', 'summary', 'body', 'created_at', 'updated_at']);
            if (! $article) {
                return null;
            }
            $text = trim((string) preg_replace('/\s+/u', ' ', strip_tags(Str::markdown((string) $article->body, ['html_input' => 'strip', 'allow_unsafe_links' => false]))));
            $url = $home.'/'.rawurlencode($article->slug);
            $page['title'] = Str::limit($article->title, 60, '').' | '.$tenant->name;
            $page['description'] = Str::limit($article->summary ?: $text, 160) ?: $page['description'];
            $page['canonical'] = $url;
            $page['index'] = true;
            $page['type'] = 'article';
            $page['jsonld'][] = [
                '@context' => 'https://schema.org', '@type' => 'Article', 'headline' => Str::limit($article->title, 110, ''),
                'description' => $page['description'], 'inLanguage' => 'pt-BR', 'mainEntityOfPage' => $url,
                'datePublished' => $this->iso($article->created_at), 'dateModified' => $this->iso($article->updated_at ?: $article->created_at),
                'author' => ['@type' => 'Organization', 'name' => $tenant->name], 'publisher' => ['@type' => 'Organization', 'name' => $tenant->name],
            ];
            $page['jsonld'][] = [
                '@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => [
                    ['@type' => 'ListItem', 'position' => 1, 'name' => $center, 'item' => $home],
                    ['@type' => 'ListItem', 'position' => 2, 'name' => $article->title, 'item' => $url],
                ],
            ];
            $page['body'] = '<p><a href="/ajuda/'.e($tenant->slug).'">'.e($center).'</a></p><article><h1>'.e($article->title).'</h1>'
                .($article->summary ? '<p>'.e($article->summary).'</p>' : '').'<p>'.e(Str::limit($text, 5000)).'</p></article>';

            return $page;
        } catch (\Throwable) {
            return null;
        }
    }

    /** Configuração da página inicial (Editor da página inicial, no super admin). */
    private function landing(): array
    {
        try {
            return (array) (DB::table('landing_page_settings')->orderBy('created_at')->first() ?? []);
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * Funções e perguntas do site: as salvas no Editor ou, vazias, o padrão do sistema
     * (o mesmo arquivo que a página usa). Seção oculta no Editor não entra.
     *
     * @return array{0: list<array{title: string, description: string, items: list<string>}>, 1: list<array{question: string, answer: string}>}
     */
    private function siteContent(array $landing): array
    {
        $json = fn ($v) => is_string($v) ? json_decode($v, true) : $v;
        $sections = (array) ($json($landing['sections'] ?? null) ?: []);
        $default = json_decode((string) @file_get_contents(base_path('src/lib/landing/conteudo-padrao.json')), true) ?: [];
        $pick = function (string $key) use ($json, $landing, $sections, $default): array {
            if (($sections[$key] ?? true) === false) {
                return [];
            }
            $saved = $json($landing[$key] ?? null);

            return is_array($saved) && $saved ? $saved : (array) ($default[$key] ?? []);
        };
        $modules = array_values(array_filter(array_map(fn ($m) => [
            'title' => trim((string) ($m['title'] ?? '')),
            'description' => (string) ($m['description'] ?? ''),
            'items' => array_values(array_filter(array_map('strval', (array) ($m['items'] ?? [])))),
        ], $pick('modules')), fn ($m) => $m['title'] !== ''));
        $faq = array_values(array_filter(array_map(fn ($q) => [
            'question' => trim((string) ($q['question'] ?? '')), 'answer' => trim((string) ($q['answer'] ?? '')),
        ], $pick('faq')), fn ($q) => $q['question'] !== '' && $q['answer'] !== ''));

        return [$modules, $faq];
    }

    private function siteName(array $landing): string
    {
        $name = trim((string) ($landing['hero_title'] ?? ''));

        // Título do topo curto serve como nome do sistema; frase longa não
        return $name !== '' && mb_strlen($name) <= 30 ? $name : (string) config('app.name', 'OmniFlow');
    }

    private function landingDescription(array $landing): string
    {
        $description = trim((string) ($landing['meta_description'] ?? ''));

        return Str::limit($description !== '' ? $description
            : 'Atenda seus clientes pelo WhatsApp, Instagram, Facebook e Telegram em um só lugar, com chatbot, inteligência artificial, CRM e relatórios para toda a equipe.', 160);
    }

    private function absolute(string $base, ?string $url): ?string
    {
        $url = trim((string) $url);
        if ($url === '') {
            return null;
        }
        if (preg_match('#^https?://#i', $url)) {
            return $url;
        }

        return str_starts_with($url, '/') && ! str_starts_with($url, '//') ? $base.$url : null;
    }

    private function date(mixed $value): ?string
    {
        $time = $value ? strtotime((string) $value) : false;

        return $time ? date('Y-m-d', $time) : null;
    }

    private function iso(mixed $value): ?string
    {
        $time = $value ? strtotime((string) $value) : false;

        return $time ? date('c', $time) : null;
    }
}
