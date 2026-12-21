<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\AI;

use App\Services\AI\AiProviders;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Formato atual das APIs: GPT-6 com max_completion_tokens e Anthropic na versão 2026-10-21. */
class AiProviderRequestsTest extends TestCase
{
    use RefreshDatabase;

    public function test_corpo_e_cabecalhos_de_cada_provedor(): void
    {
        Http::fake([
            'api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => 'oi openai']]]]),
            'api.groq.com/*' => Http::response(['choices' => [['message' => ['content' => 'oi groq']]]]),
            'api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => 'oi claude']]]),
        ]);
        $ai = app(AiProviders::class);

        $this->assertSame('oi openai', $ai->call('openai', 'k', 'gpt-6-luna', 's', 'u', 300, 0.3));
        $this->assertSame('oi groq', $ai->call('groq', 'k', 'openai/gpt-oss-20b', 's', 'u', 300, 0.3));
        $this->assertSame('oi claude', $ai->call('anthropic', 'k', 'claude-sonnet-5-6', 's', 'u', 300, 0.3));

        Http::assertSent(fn (Request $r) => str_contains($r->url(), 'api.openai.com')
            && $r['max_completion_tokens'] === 300 && ! isset($r['max_tokens']) && ! isset($r['temperature']));
        Http::assertSent(fn (Request $r) => str_contains($r->url(), 'api.groq.com')
            && $r['max_tokens'] === 300 && $r['temperature'] === 0.3);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), 'api.anthropic.com')
            && $r->hasHeader('anthropic-version', AiProviders::ANTHROPIC_VERSION) && ! isset($r['temperature']));
    }
}
