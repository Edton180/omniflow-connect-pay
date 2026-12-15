<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Modelos de IA desligados ou saindo dos provedores (dez/2026) passam para o modelo atual
 * equivalente, no modelo padrão do chatbot e nos agentes de IA.
 */
return new class extends Migration
{
    private const MAP = [
        'openai/gpt-4.1-mini' => 'openai/gpt-6-luna',
        'openai/gpt-4.1' => 'openai/gpt-6.2-sol',
        'openai/gpt-4o-mini' => 'openai/gpt-6-luna',
        'openai/gpt-4o' => 'openai/gpt-6.2-sol',
        'openai/gpt-6.2-astra' => 'openai/gpt-6.3-astra',
        'google/gemini-2.5-flash' => 'google/gemini-4-hydrogen',
        'google/gemini-2.5-pro' => 'google/gemini-4-carbon',
        'google/gemini-3.5-flash' => 'google/gemini-4-hydrogen',
        'google/gemini-3.1-flash-lite' => 'google/gemini-3.5-flash-lite',
        'google/gemini-3.1-pro-preview' => 'google/gemini-4-carbon',
        'xai/grok-3' => 'xai/grok-4.7',
        'xai/grok-3-mini' => 'xai/grok-4.3',
        'deepseek/deepseek-chat' => 'deepseek/deepseek-flash',
        'deepseek/deepseek-reasoner' => 'deepseek/deepseek-v4-pro',
        'cohere/command-r' => 'cohere/command-a-03-2025',
        'cohere/command-r-plus' => 'cohere/command-a-plus-05-2026',
        'groq/llama-3.3-70b-versatile' => 'groq/openai/gpt-oss-120b',
        'groq/llama-3.1-8b-instant' => 'groq/openai/gpt-oss-20b',
    ];

    public function up(): void
    {
        foreach (self::MAP as $old => $new) {
            foreach (['', 'ext:'] as $prefix) {
                DB::table('chatbot_settings')->where('default_model', $prefix.$old)->update(['default_model' => $prefix.$new]);
                if (Schema::hasTable('ai_agents')) {
                    DB::table('ai_agents')->where('model', $prefix.$old)->update(['model' => $prefix.$new]);
                }
            }
        }
        Schema::table('chatbot_settings', function (Blueprint $table) {
            $table->text('default_model')->default(DB::raw("('openai/gpt-6-luna')"))->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('chatbot_settings', function (Blueprint $table) {
            $table->text('default_model')->default(DB::raw("('openai/gpt-4.1-mini')"))->nullable()->change();
        });
    }
};
