<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Modelos de mensagem, fase 6: as respostas rápidas viram modelos com título, mídia, onde podem
 * ser usados (atendimento, campanha, sequência, agendada) e filas; cada usuário ganha um nível de
 * permissão para os modelos.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quick_replies', function (Blueprint $table) {
            $table->string('title', 120)->nullable();
            $table->json('uses')->nullable(); // service, campaign, sequence, scheduled; vazio: em todo lugar
            $table->json('queue_ids')->nullable(); // filas do atendimento; vazio: todas
            $table->text('media_url')->nullable();
            $table->string('media_type', 20)->nullable();
            $table->uuid('created_by')->nullable();
        });
        Schema::table('profiles', function (Blueprint $table) {
            $table->string('template_access', 10)->nullable(); // full, own, use; vazio: full
        });
    }

    public function down(): void
    {
        Schema::table('quick_replies', function (Blueprint $table) {
            $table->dropColumn(['title', 'uses', 'queue_ids', 'media_url', 'media_type', 'created_by']);
        });
        Schema::table('profiles', function (Blueprint $table) {
            $table->dropColumn('template_access');
        });
    }
};
