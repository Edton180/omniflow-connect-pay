<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Estoque: entrada de nota de compra (com fornecedor e custo médio) e inventário
 * (balanço por contagem). As duas gravam o cabeçalho aqui; cada produto movido
 * continua indo para stock_movements, como toda mudança de estoque.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('stock_entries')) {
            Schema::create('stock_entries', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('store_id')->nullable();
                $table->string('supplier_document', 20)->nullable();
                $table->string('supplier_name')->nullable();
                // Chave de 44 dígitos da NF-e de compra: impede dar entrada duas vezes na mesma nota
                $table->string('nf_key', 44)->nullable();
                $table->string('nf_number', 20)->nullable();
                $table->dateTime('issued_at', 6)->nullable();
                $table->decimal('total', 15, 2)->default(0);
                $table->json('items');
                $table->text('notes')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->unique(['tenant_id', 'nf_key'], 'stock_entries_tenant_nf_key');
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            });
        }

        if (! Schema::hasTable('stock_counts')) {
            Schema::create('stock_counts', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('store_id')->nullable();
                $table->json('items');
                $table->integer('products_counted')->default(0);
                $table->integer('products_changed')->default(0);
                // Valor (a preço de custo) das diferenças: positivo sobrou, negativo faltou
                $table->decimal('difference_value', 15, 2)->default(0);
                $table->text('notes')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            });
        }

        if (! Schema::hasColumn('products', 'supplier_name')) {
            Schema::table('products', function (Blueprint $table) {
                $table->string('supplier_name')->nullable();
                $table->string('supplier_code', 60)->nullable();
                $table->string('unit', 6)->default('UN')->nullable();
            });
        }

        if (! Schema::hasColumn('stock_movements', 'unit_cost')) {
            Schema::table('stock_movements', function (Blueprint $table) {
                $table->decimal('unit_cost', 15, 4)->nullable();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_counts');
        Schema::dropIfExists('stock_entries');
        if (Schema::hasColumn('stock_movements', 'unit_cost')) {
            Schema::table('stock_movements', fn (Blueprint $t) => $t->dropColumn('unit_cost'));
        }
        if (Schema::hasColumn('products', 'supplier_name')) {
            Schema::table('products', fn (Blueprint $t) => $t->dropColumn(['supplier_name', 'supplier_code', 'unit']));
        }
    }
};
