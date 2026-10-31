<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Estrutura gerada a partir do banco original e revisada para MySQL 8 / MariaDB 10.6.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_configs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('provider');
            $table->text('api_key_encrypted');
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'provider'], 'ai_configs_tenant_id_provider_key');
            $table->index(['tenant_id'], 'idx_ai_configs_tenant');
        });

        Schema::create('ai_knowledge_base', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('type');
            $table->text('title')->nullable();
            $table->text('question')->nullable();
            $table->text('answer')->nullable();
            $table->text('content')->nullable();
            $table->text('category')->nullable();
            $table->json('tags')->default(DB::raw('(\'[]\')'))->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->integer('priority')->default(0)->nullable();
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id'], 'idx_ai_knowledge_base_tenant');
            $table->index(['type'], 'idx_ai_knowledge_base_type');
            $table->index(['is_active'], 'idx_ai_knowledge_base_active');
        });

        Schema::create('chatbot_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->boolean('is_active')->default(false)->nullable();
            $table->decimal('default_confidence_threshold', 15, 4)->default(0.7)->nullable();
            $table->text('fallback_message')->default(DB::raw('(\'Não entendi sua mensagem. Vou transferir você para um atendente.\')'))->nullable();
            $table->text('transfer_message')->default(DB::raw('(\'Aguarde um momento, estou transferindo você para um atendente.\')'))->nullable();
            $table->text('welcome_message')->default(DB::raw('(\'Olá! Sou o assistente virtual. Como posso ajudar?\')'))->nullable();
            $table->json('enabled_channels')->default(DB::raw('(\'["telegram", "whatsapp", "webchat"]\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->string('ai_provider')->default('openai')->nullable();
            $table->boolean('suggestions_enabled')->default(true)->nullable();
            $table->string('suggestions_tone')->default('professional')->nullable();
            $table->integer('suggestions_count')->default(3)->nullable();
            $table->boolean('auto_improve_enabled')->default(true)->nullable();
            $table->boolean('auto_summary_enabled')->default(true)->nullable();
            $table->boolean('auto_translate_enabled')->default(false)->nullable();
            $table->text('default_model')->default(DB::raw('(\'openai/gpt-4.1-mini\')'))->nullable();
            $table->text('personality_prompt')->nullable();
            $table->string('tone')->default('professional')->nullable();
            $table->integer('max_tokens')->default(1000)->nullable();
            $table->decimal('temperature', 15, 4)->default(0.7)->nullable();
            $table->integer('rate_limit')->default(100)->nullable();
            $table->unique(['tenant_id'], 'chatbot_settings_tenant_id_key');
        });

        Schema::create('chatbot_intents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->json('examples')->default(DB::raw('(\'[]\')'))->nullable();
            $table->text('response')->nullable();
            $table->text('action')->default(DB::raw('(\'respond\')'))->nullable();
            $table->decimal('confidence_threshold', 15, 4)->default(0.8)->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id'], 'idx_chatbot_intents_tenant');
            $table->index(['is_active'], 'idx_chatbot_intents_active');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('chatbot_intents');
        Schema::dropIfExists('chatbot_settings');
        Schema::dropIfExists('ai_knowledge_base');
        Schema::dropIfExists('ai_configs');
    }
};
