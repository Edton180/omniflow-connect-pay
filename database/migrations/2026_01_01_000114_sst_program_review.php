<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 4c: revisão de programas e laudos antes da emissão (com tarefa para o
 * revisor) e laudo externo, feito por outro prestador, anexado em PDF.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sst_programs', function (Blueprint $table) {
            $table->uuid('reviewer_id')->nullable(); // sst_professionals
            $table->uuid('review_task_id')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->string('review_note', 500)->nullable();
            $table->boolean('external')->default(false);
            $table->string('attachment_url', 500)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('sst_programs', function (Blueprint $table) {
            $table->dropColumn(['reviewer_id', 'review_task_id', 'reviewed_at', 'review_note', 'external', 'attachment_url']);
        });
    }
};
