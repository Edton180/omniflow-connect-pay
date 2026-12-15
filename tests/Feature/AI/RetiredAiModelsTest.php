<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\AI;

use App\Data\Schema;
use App\Services\AI\AiProviders;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Modelos de IA desligados passam para o equivalente atual (migração 000052). */
class RetiredAiModelsTest extends TestCase
{
    use RefreshDatabase;

    public function test_modelos_antigos_viram_os_atuais(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('chatbot_settings')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'default_model' => 'ext:openai/gpt-4.1-mini']);
        foreach (['ext:groq/llama-3.3-70b-versatile', 'deepseek/deepseek-chat', 'ext:anthropic/claude-sonnet-5-5'] as $i => $model) {
            DB::table('ai_agents')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'name' => "A{$i}", 'model' => $model, 'channel_ids' => '[]', 'created_at' => now(), 'updated_at' => now()]);
        }

        (require database_path('migrations/2026_01_01_000052_update_retired_ai_models.php'))->up();

        $this->assertSame('ext:openai/gpt-6-luna', DB::table('chatbot_settings')->value('default_model'));
        $this->assertSame(['ext:groq/openai/gpt-oss-120b', 'deepseek/deepseek-flash', 'ext:anthropic/claude-sonnet-5-5'], DB::table('ai_agents')->orderBy('name')->pluck('model')->all());
        $this->assertSame(['groq', 'openai/gpt-oss-120b'], AiProviders::parseModel('ext:groq/openai/gpt-oss-120b'));

        $other = Schema::newId();
        DB::table('tenants')->insert(['id' => $other, 'name' => 'Nova', 'slug' => 'nova', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('chatbot_settings')->insert(['id' => Schema::newId(), 'tenant_id' => $other]);
        $this->assertSame('openai/gpt-6-luna', DB::table('chatbot_settings')->where('tenant_id', $other)->value('default_model'));
    }
}
