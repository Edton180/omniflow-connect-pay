<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Pesquisa de satisfação (CSAT) completa (fase 8a): estilo da nota (carinhas, emojis, estrelas
 * ou nota de 0 a 10), comentário depois da nota, regra de envio, pesquisas próprias por canal e
 * equipe, e o que cada avaliação precisa para os relatórios por equipe, canal e mês.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('evaluation_settings', function (Blueprint $table) {
            $table->string('style', 10)->nullable(); // humor (3), emoji (5), stars (5), nps (0 a 10); vazio = pela escala antiga
            $table->boolean('ask_comment')->default(false);
            $table->string('send_rule', 12)->default('always'); // always | interaction (só se um atendente respondeu)
        });
        Schema::create('csat_surveys', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 80);
            $table->boolean('active')->default(true);
            $table->json('channel_ids')->nullable(); // vazio = todos os canais
            $table->json('queue_ids')->nullable(); // vazio = todas as equipes
            $table->string('style', 10)->default('stars');
            $table->text('message')->nullable();
            $table->text('thank_you_message')->nullable();
            $table->boolean('ask_comment')->default(false);
            $table->timestamps();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::table('evaluations', function (Blueprint $table) {
            $table->unsignedTinyInteger('scale')->nullable(); // 3, 5 ou 10; vazio = 5 (avaliações antigas)
            $table->uuid('survey_id')->nullable();
            $table->uuid('queue_id')->nullable()->index();
            $table->uuid('channel_id')->nullable();
        });
        Schema::table('tickets', function (Blueprint $table) {
            $table->timestamp('csat_sent_at')->nullable(); // pesquisa enviada (taxa de resposta)
        });

        // Ranking por atendente com notas de escalas diferentes: média levada a 0–5 e "satisfeito" pela escala
        DB::statement(<<<'SQL'
            CREATE OR REPLACE VIEW evaluation_rankings AS
            SELECT
                e.tenant_id,
                e.agent_id,
                p.full_name AS agent_name,
                p.avatar_url,
                COUNT(e.id) AS total_evaluations,
                ROUND(AVG(e.score * 5 / COALESCE(e.scale, 5)), 2) AS average_score,
                SUM(CASE WHEN (COALESCE(e.scale, 5) = 5 AND e.score >= 4) OR (e.scale = 3 AND e.score = 3) OR (e.scale = 10 AND e.score >= 9) THEN 1 ELSE 0 END) AS positive_evaluations,
                SUM(CASE WHEN (COALESCE(e.scale, 5) = 5 AND e.score <= 2) OR (e.scale = 3 AND e.score = 1) OR (e.scale = 10 AND e.score <= 6) THEN 1 ELSE 0 END) AS negative_evaluations,
                ROUND(SUM(CASE WHEN (COALESCE(e.scale, 5) = 5 AND e.score >= 4) OR (e.scale = 3 AND e.score = 3) OR (e.scale = 10 AND e.score >= 9) THEN 1 ELSE 0 END) / NULLIF(COUNT(e.id), 0) * 100, 1) AS satisfaction_rate
            FROM evaluations e
            LEFT JOIN profiles p ON e.agent_id = p.id
            WHERE e.agent_id IS NOT NULL
            GROUP BY e.tenant_id, e.agent_id, p.full_name, p.avatar_url
        SQL);
    }

    public function down(): void
    {
        DB::statement(<<<'SQL'
            CREATE OR REPLACE VIEW evaluation_rankings AS
            SELECT
                e.tenant_id,
                e.agent_id,
                p.full_name AS agent_name,
                p.avatar_url,
                COUNT(e.id) AS total_evaluations,
                ROUND(AVG(e.score), 2) AS average_score,
                SUM(CASE WHEN e.score >= 4 THEN 1 ELSE 0 END) AS positive_evaluations,
                SUM(CASE WHEN e.score <= 2 THEN 1 ELSE 0 END) AS negative_evaluations,
                ROUND(SUM(CASE WHEN e.score >= 4 THEN 1 ELSE 0 END) / NULLIF(COUNT(e.id), 0) * 100, 1) AS satisfaction_rate
            FROM evaluations e
            LEFT JOIN profiles p ON e.agent_id = p.id
            WHERE e.agent_id IS NOT NULL
            GROUP BY e.tenant_id, e.agent_id, p.full_name, p.avatar_url
        SQL);
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropColumn('csat_sent_at');
        });
        Schema::table('evaluations', function (Blueprint $table) {
            $table->dropIndex(['queue_id']);
            $table->dropColumn(['scale', 'survey_id', 'queue_id', 'channel_id']);
        });
        Schema::dropIfExists('csat_surveys');
        Schema::table('evaluation_settings', function (Blueprint $table) {
            $table->dropColumn(['style', 'ask_comment', 'send_rule']);
        });
    }
};
