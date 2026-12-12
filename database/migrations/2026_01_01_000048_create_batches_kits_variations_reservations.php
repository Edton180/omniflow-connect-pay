<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Estoque avançado:
 * - lotes (product_batches): vários lotes e validades por produto; a venda baixa do
 *   lote que vence primeiro e stock_movement_batches guarda de qual lote saiu;
 * - kit (product_components): produto formado por outros, que baixa os componentes;
 * - variações: produto "pai" (product_type = variable) com filhos por tamanho/cor;
 * - reservas (stock_reservations): quantidade separada para um cliente até uma data;
 * - devolução de compra (supplier_returns): mercadoria devolvida ao fornecedor.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('product_batches')) {
            Schema::create('product_batches', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('product_id')->index();
                $table->string('batch', 60);
                $table->date('expiry_date')->nullable();
                $table->date('manufactured_at')->nullable();
                $table->decimal('quantity', 15, 3)->default(0);
                $table->decimal('unit_cost', 15, 4)->nullable();
                $table->uuid('stock_entry_id')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->dateTime('updated_at', 6)->useCurrent()->nullable();
                $table->unique(['product_id', 'batch'], 'product_batches_product_batch');
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
                $table->foreign('product_id')->references('id')->on('products')->cascadeOnDelete();
            });
        }
        if (! Schema::hasTable('stock_movement_batches')) {
            Schema::create('stock_movement_batches', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('movement_id')->index();
                $table->uuid('batch_id')->index();
                $table->uuid('service_order_id')->nullable()->index();
                $table->decimal('quantity', 15, 3);
            });
        }
        if (! Schema::hasTable('product_components')) {
            Schema::create('product_components', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('kit_id')->index();
                $table->uuid('component_id')->index();
                $table->decimal('quantity', 15, 3);
                $table->unique(['kit_id', 'component_id'], 'product_components_kit_component');
                $table->foreign('kit_id')->references('id')->on('products')->cascadeOnDelete();
                $table->foreign('component_id')->references('id')->on('products')->cascadeOnDelete();
            });
        }
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'parent_id')) {
                $table->uuid('parent_id')->nullable()->index();
            }
            if (! Schema::hasColumn('products', 'variation')) {
                // Nos filhos: {"Tamanho": "M", "Cor": "Azul"}
                $table->json('variation')->nullable();
            }
            if (! Schema::hasColumn('products', 'variation_options')) {
                // No pai: {"Tamanho": ["P", "M", "G"], "Cor": ["Azul"]}
                $table->json('variation_options')->nullable();
            }
        });
        if (! Schema::hasTable('stock_reservations')) {
            Schema::create('stock_reservations', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('product_id')->index();
                $table->uuid('store_id')->nullable();
                $table->uuid('contact_id')->nullable()->index();
                $table->decimal('quantity', 15, 3);
                // active, converted (virou venda), cancelled, expired
                $table->string('status', 20)->default('active');
                $table->date('expires_at')->nullable();
                $table->string('notes', 500)->nullable();
                $table->uuid('service_order_id')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->dateTime('updated_at', 6)->useCurrent()->nullable();
                $table->index(['tenant_id', 'status'], 'stock_reservations_tenant_status');
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
                $table->foreign('product_id')->references('id')->on('products')->cascadeOnDelete();
            });
        }
        if (! Schema::hasTable('supplier_returns')) {
            Schema::create('supplier_returns', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->unsignedInteger('number');
                $table->uuid('stock_entry_id')->nullable()->index();
                $table->uuid('store_id')->nullable();
                $table->string('supplier_name')->nullable();
                $table->string('supplier_document', 20)->nullable();
                $table->string('nf_key', 44)->nullable();
                $table->string('nf_number', 20)->nullable();
                $table->json('items');
                $table->decimal('total', 15, 2)->default(0);
                $table->string('reason', 500);
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->unique(['tenant_id', 'number'], 'supplier_returns_tenant_number');
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('supplier_returns');
        Schema::dropIfExists('stock_reservations');
        foreach (['variation_options', 'variation', 'parent_id'] as $col) {
            if (Schema::hasColumn('products', $col)) {
                Schema::table('products', fn (Blueprint $t) => $t->dropColumn($col));
            }
        }
        Schema::dropIfExists('product_components');
        Schema::dropIfExists('stock_movement_batches');
        Schema::dropIfExists('product_batches');
    }
};
