<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\HelpCenter;

use App\Data\Schema;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Central de ajuda pública: só com a central ativa e só artigos publicados. */
class PublicHelpCenterTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja Azul', 'slug' => 'loja-azul', 'is_active' => true, 'help_center_enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->article('como-pagar', 'Como pagar', 'Pagamentos', true, 'Use **PIX** ou cartão.');
        $this->article('trocas', 'Trocas e devoluções', 'Pagamentos', true, 'Em até 7 dias.');
        $this->article('rascunho', 'Rascunho interno', 'Pagamentos', false, 'Não publicar.');
    }

    private function article(string $slug, string $title, string $category, bool $published, string $body): void
    {
        DB::table('help_articles')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'slug' => $slug, 'title' => $title, 'category' => $category, 'body' => $body, 'is_published' => $published, 'views' => 0, 'position' => 0, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_lists_only_published_articles(): void
    {
        $res = $this->getJson('/api/ajuda/loja-azul')->assertOk();
        $this->assertSame('Central de ajuda de Loja Azul', $res->json('center.title'));
        $this->assertEqualsCanonicalizing(['como-pagar', 'trocas'], array_column($res->json('articles'), 'slug'));
    }

    public function test_search_filters_articles(): void
    {
        $res = $this->getJson('/api/ajuda/loja-azul?q=PIX')->assertOk();
        $this->assertSame(['como-pagar'], array_column($res->json('articles'), 'slug'));
        $this->getJson('/api/ajuda/loja-azul?q=%25')->assertOk()->assertJsonCount(0, 'articles');
    }

    public function test_article_counts_views_and_lists_related(): void
    {
        $res = $this->getJson('/api/ajuda/loja-azul/como-pagar')->assertOk();
        $this->assertSame('Como pagar', $res->json('article.title'));
        $this->assertNull($res->json('article.id'));
        $this->assertSame(['trocas'], array_column($res->json('related'), 'slug'));
        $this->assertSame(1, (int) DB::table('help_articles')->where('slug', 'como-pagar')->value('views'));
    }

    public function test_unpublished_article_is_hidden(): void
    {
        $this->getJson('/api/ajuda/loja-azul/rascunho')->assertNotFound();
    }

    public function test_disabled_center_is_hidden(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['help_center_enabled' => false]);
        $this->getJson('/api/ajuda/loja-azul')->assertNotFound();
        $this->getJson('/api/ajuda/loja-azul/como-pagar')->assertNotFound();
    }
}
