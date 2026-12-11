<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pedido de compra ao fornecedor: rascunho → enviado → recebido em parte → recebido
 * (ou cancelado). O recebimento dá entrada no estoque pela mesma rotina da entrada
 * de nota (custo médio, histórico), e o pedido guarda quanto de cada item já chegou.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('purchase_orders')) {
            Schema::create('purchase_orders', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->unsignedInteger('number');
                $table->uuid('store_id')->nullable();
                $table->string('supplier_name')->nullable();
                $table->string('supplier_document', 20)->nullable();
                $table->string('supplier_contact')->nullable();
                // draft, sent, partial, received, cancelled
                $table->string('status', 20)->default('draft');
                $table->date('expected_at')->nullable();
                $table->json('items');
                $table->decimal('total', 15, 2)->default(0);
                $table->text('notes')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('sent_at', 6)->nullable();
                $table->dateTime('received_at', 6)->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->dateTime('updated_at', 6)->useCurrent()->nullable();
                $table->unique(['tenant_id', 'number'], 'purchase_orders_tenant_number');
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            });
        }

        if (! Schema::hasColumn('stock_entries', 'purchase_order_id')) {
            Schema::table('stock_entries', function (Blueprint $table) {
                $table->uuid('purchase_order_id')->nullable()->index();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('stock_entries', 'purchase_order_id')) {
            Schema::table('stock_entries', fn (Blueprint $t) => $t->dropColumn('purchase_order_id'));
        }
        Schema::dropIfExists('purchase_orders');
    }
};
