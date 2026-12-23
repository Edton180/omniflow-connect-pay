<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Equipe de agentes de IA:
 * - ai_agents.role: agent (atende) ou supervisor (entende a intenção e passa para o agente certo da equipe, team_ids).
 * - ai_agents.skills: habilidades que o agente pode usar na conversa (etiquetas, transferir, concluir, CRM, contato, sequência...).
 * - ai_agents.tone / reply_length / split_messages: tom, tamanho da resposta e quebra de textos longos em várias mensagens.
 * - ai_agents.silent: executa as habilidades sem responder o cliente.
 * - ai_agent_logs: histórico de cada ação da IA (resposta, passagem, habilidade usada, erro).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_agents', function (Blueprint $table) {
            $table->text('description')->nullable();
            $table->string('role', 16)->default('agent');
            $table->json('team_ids')->nullable();
            $table->json('skills')->nullable();
            $table->string('tone', 16)->default('friendly');
            $table->string('reply_length', 16)->default('short');
            $table->boolean('split_messages')->default(false);
            $table->boolean('silent')->default(false);
        });
        Schema::create('ai_agent_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('agent_id')->nullable()->index();
            $table->uuid('ticket_id')->nullable()->index();
            $table->string('kind', 20);
            $table->text('summary');
            $table->json('detail')->nullable();
            $table->dateTime('created_at', 6)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_agent_logs');
        Schema::table('ai_agents', function (Blueprint $table) {
            $table->dropColumn(['description', 'role', 'team_ids', 'skills', 'tone', 'reply_length', 'split_messages', 'silent']);
        });
    }
};
