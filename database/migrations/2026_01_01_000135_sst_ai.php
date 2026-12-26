<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 10a: histórico do assistente de IA (sugestão de exames, rascunho do PCMSO,
 * riscos vistos em foto do ambiente, leitura de atestado e resumo da empresa).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_ai_runs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->nullable()->index();
            $table->string('kind', 20); // exams, pcmso, photo, atestado, summary
            $table->string('title', 200);
            $table->json('input')->nullable(); // parâmetros escolhidos (sem a imagem)
            $table->longText('output'); // JSON devolvido pela IA, já conferido
            $table->string('provider', 40)->nullable();
            $table->string('model', 120)->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_ai_runs');
    }
};
