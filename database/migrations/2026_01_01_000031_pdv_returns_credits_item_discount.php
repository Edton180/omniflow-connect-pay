<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV: desconto por item, devolução/troca de venda, crédito do cliente na loja
 * fechamento de caixa conferido por forma de pagamento e produtos favoritos do caixa.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('service_order_items', 'discount')) {
            Schema::table('service_order_items', function (Blueprint $table) {
                $table->decimal('discount', 12, 2)->default(0);
            });
        }
        if (! Schema::hasColumn('products', 'pdv_favorite')) {
            Schema::table('products', function (Blueprint $table) {
                $table->boolean('pdv_favorite')->default(false);
            });
        }
        if (! Schema::hasColumn('cash_registers', 'counted_by_method')) {
            Schema::table('cash_registers', function (Blueprint $table) {
                $table->json('counted_by_method')->nullable();
            });
        }

        if (! Schema::hasTable('sale_returns')) {
            Schema::create('sale_returns', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('service_order_id')->index();
                $table->uuid('cash_register_id')->nullable()->index();
                $table->uuid('contact_id')->nullable();
                $table->json('items');
                $table->decimal('total', 12, 2)->default(0);
                $table->string('refund_method', 30);
                $table->text('reason')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
                $table->foreign('service_order_id')->references('id')->on('service_orders')->cascadeOnDelete();
            });
        }

        if (! Schema::hasTable('customer_credits')) {
            Schema::create('customer_credits', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('contact_id')->index();
                // Positivo: crédito gerado (devolução). Negativo: crédito usado numa venda.
                $table->decimal('amount', 12, 2);
                $table->uuid('service_order_id')->nullable()->index();
                $table->uuid('sale_return_id')->nullable();
                $table->string('description')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
                $table->foreign('contact_id')->references('id')->on('contacts')->cascadeOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_credits');
        Schema::dropIfExists('sale_returns');
        foreach (['cash_registers' => 'counted_by_method', 'service_order_items' => 'discount', 'products' => 'pdv_favorite'] as $table => $column) {
            if (Schema::hasColumn($table, $column)) {
                Schema::table($table, fn (Blueprint $t) => $t->dropColumn($column));
            }
        }
    }
};
