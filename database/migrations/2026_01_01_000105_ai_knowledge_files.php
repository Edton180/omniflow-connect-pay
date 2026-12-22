<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Base de conhecimento com arquivos e tabelas:
 * - ai_knowledge_base.type ganha "file" (texto de PDF/Word/TXT em content) e "table" (planilha/CSV).
 * - ai_knowledge_rows: linhas das tabelas, com texto de busca (a IA recebe só as linhas que combinam com a conversa).
 * - ai_knowledge_base.content vira longText (arquivos grandes).
 * - ai_agents.knowledge_categories: categorias da base que o agente usa (vazio = todas).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_knowledge_base', function (Blueprint $table) {
            $table->longText('content')->nullable()->change();
        });
        Schema::create('ai_knowledge_rows', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('item_id')->index();
            $table->unsignedInteger('position')->default(0);
            $table->json('data');
            $table->text('search');
            $table->foreign('item_id')->references('id')->on('ai_knowledge_base')->cascadeOnDelete();
        });
        Schema::table('ai_agents', function (Blueprint $table) {
            $table->json('knowledge_categories')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('ai_agents', function (Blueprint $table) {
            $table->dropColumn('knowledge_categories');
        });
        Schema::dropIfExists('ai_knowledge_rows');
    }
};
