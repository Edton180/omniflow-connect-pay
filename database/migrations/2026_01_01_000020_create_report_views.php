<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Visões de relatório usadas pelas telas de avaliações e pagamentos.
 * (Leitura apenas; a API de dados aplica as regras de acesso por empresa.)
 */
return new class extends Migration
{
    public function up(): void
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

        DB::statement(<<<'SQL'
            CREATE OR REPLACE VIEW payment_statistics AS
            SELECT
                tenant_id,
                COUNT(*) AS total_payments,
                SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END) AS total_revenue,
                SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) AS pending_revenue,
                SUM(CASE WHEN status = 'failed' THEN amount ELSE 0 END) AS failed_revenue,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
                SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count,
                AVG(CASE WHEN status = 'completed' THEN amount END) AS avg_payment_value,
                MAX(created_at) AS last_payment_date
            FROM payments
            GROUP BY tenant_id
        SQL);
    }

    public function down(): void
    {
        DB::statement('DROP VIEW IF EXISTS evaluation_rankings');
        DB::statement('DROP VIEW IF EXISTS payment_statistics');
    }
};
