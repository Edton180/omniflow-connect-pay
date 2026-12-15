<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Revenda: a empresa parceira (is_partner) cria e administra as empresas-clientes dela
 * (parent_tenant_id), até o limite definido pelo administrador do sistema.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('is_partner')->default(false);
            $table->integer('partner_max_clients')->nullable();
            $table->uuid('parent_tenant_id')->nullable()->index('idx_tenants_parent');
            $table->foreign('parent_tenant_id', 'tenants_parent_tenant_id_fkey')->references('id')->on('tenants')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropForeign('tenants_parent_tenant_id_fkey');
            $table->dropIndex('idx_tenants_parent');
            $table->dropColumn(['is_partner', 'partner_max_clients', 'parent_tenant_id']);
        });
    }
};
