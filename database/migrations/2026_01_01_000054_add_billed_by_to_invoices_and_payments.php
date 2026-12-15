<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Revenda, etapa 2: a fatura e o pagamento de uma empresa-cliente são cobrados pelo parceiro
 * (billed_by_tenant_id). Vazio = cobrança da plataforma.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['invoices', 'payments'] as $table) {
            Schema::table($table, function (Blueprint $t) use ($table) {
                $t->uuid('billed_by_tenant_id')->nullable()->index("idx_{$table}_billed_by");
                $t->foreign('billed_by_tenant_id', "{$table}_billed_by_tenant_id_fkey")->references('id')->on('tenants')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        foreach (['invoices', 'payments'] as $table) {
            Schema::table($table, function (Blueprint $t) use ($table) {
                $t->dropForeign("{$table}_billed_by_tenant_id_fkey");
                $t->dropIndex("idx_{$table}_billed_by");
                $t->dropColumn('billed_by_tenant_id');
            });
        }
    }
};
