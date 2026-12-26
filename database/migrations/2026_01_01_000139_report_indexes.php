<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Relatórios de atendimento (fase 8b): índices para somar por período sem varrer a tabela toda
 * (atendimentos abertos e encerrados por dia, contatos únicos por mês).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->index(['tenant_id', 'created_at'], 'idx_tickets_tenant_created');
            $table->index(['tenant_id', 'closed_at'], 'idx_tickets_tenant_closed');
        });
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropIndex('idx_tickets_tenant_created');
            $table->dropIndex('idx_tickets_tenant_closed');
        });
    }
};
