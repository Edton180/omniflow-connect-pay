<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV:
 * - pdv_price_tables: tabela de preço (ex.: Revenda -10%), com preço próprio por produto
 *   (pdv_price_table_items) e os clientes que compram por ela (pdv_price_table_contacts, um por cliente).
 * - products.commission_percent: comissão do produto; vazio = vale a comissão do vendedor.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pdv_price_tables', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('name');
            $t->decimal('adjust_percent', 6, 2)->default(0);
            $t->boolean('is_active')->default(true);
            $t->dateTime('created_at', 6)->useCurrent()->nullable();
            $t->dateTime('updated_at', 6)->useCurrent()->nullable();
            $t->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $t->index('tenant_id');
        });
        Schema::create('pdv_price_table_items', function (Blueprint $t) {
            $t->uuid('table_id');
            $t->uuid('product_id');
            $t->decimal('price', 12, 2);
            $t->primary(['table_id', 'product_id']);
            $t->foreign('table_id')->references('id')->on('pdv_price_tables')->cascadeOnDelete();
        });
        Schema::create('pdv_price_table_contacts', function (Blueprint $t) {
            $t->uuid('contact_id')->primary();
            $t->uuid('table_id');
            $t->foreign('table_id')->references('id')->on('pdv_price_tables')->cascadeOnDelete();
            $t->index('table_id');
        });
        Schema::table('products', function (Blueprint $t) {
            $t->decimal('commission_percent', 5, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn('commission_percent'));
        Schema::dropIfExists('pdv_price_table_contacts');
        Schema::dropIfExists('pdv_price_table_items');
        Schema::dropIfExists('pdv_price_tables');
    }
};
