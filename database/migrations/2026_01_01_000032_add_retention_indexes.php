<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Índices para a limpeza por prazo (Super Admin › Saúde do sistema) não varrer as tabelas inteiras.
 * Só cria índice: não mexe em nenhum dado.
 */
return new class extends Migration
{
    private const INDEXES = [
        ['messages', ['created_at'], 'idx_messages_created_at'],
        ['failed_jobs', ['failed_at'], 'idx_failed_jobs_failed_at'],
        ['tickets', ['tenant_id', 'status', 'closed_at'], 'idx_tickets_tenant_status_closed'],
    ];

    public function up(): void
    {
        foreach (self::INDEXES as [$table, $cols, $name]) {
            if (Schema::hasTable($table) && ! Schema::hasIndex($table, $name)) {
                Schema::table($table, fn (Blueprint $t) => $t->index($cols, $name));
            }
        }
    }

    public function down(): void
    {
        foreach (self::INDEXES as [$table, , $name]) {
            if (Schema::hasTable($table) && Schema::hasIndex($table, $name)) {
                Schema::table($table, fn (Blueprint $t) => $t->dropIndex($name));
            }
        }
    }
};
