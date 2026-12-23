<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Agentes de IA, parte 2:
 * - ai_agents.follow_up: retomar a conversa quando o cliente some ({minutes, attempts, final_message, close}).
 * - ticket_ai_sessions.follow_up_at / follow_ups: quando mandar o próximo follow-up e quantos já foram.
 * As habilidades novas (chamar API, iniciar fluxo, servidor MCP) ficam em ai_agents.skills.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_agents', function (Blueprint $table) {
            $table->json('follow_up')->nullable();
        });
        Schema::table('ticket_ai_sessions', function (Blueprint $table) {
            $table->dateTime('follow_up_at', 6)->nullable()->index();
            $table->unsignedTinyInteger('follow_ups')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('ticket_ai_sessions', function (Blueprint $table) {
            $table->dropColumn(['follow_up_at', 'follow_ups']);
        });
        Schema::table('ai_agents', function (Blueprint $table) {
            $table->dropColumn('follow_up');
        });
    }
};
