<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV, rodada 5 (restaurante, referência Sischef): mesas e comandas (pdv_tabs) com os itens lançados
 * (pdv_tab_items) e o andamento na cozinha. Ao fechar, a mesa vira uma venda normal do PDV.
 * - products.kitchen: o item vai para a tela da cozinha;
 * - pdv_settings.service_fee_percent: taxa de serviço (garçom) sugerida ao fechar a conta.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pdv_tabs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('store_id')->nullable()->index();
            $table->string('kind', 10)->default('table'); // table = mesa, tab = comanda
            $table->string('number', 20);
            $table->string('status', 12)->default('open'); // open, closed, cancelled
            $table->unsignedSmallInteger('people')->default(1);
            $table->uuid('waiter_id')->nullable();
            $table->uuid('contact_id')->nullable();
            $table->string('notes', 500)->nullable();
            $table->uuid('service_order_id')->nullable();
            $table->uuid('opened_by')->nullable();
            $table->dateTime('opened_at', 6)->useCurrent()->nullable();
            $table->dateTime('closed_at', 6)->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id', 'status']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::create('pdv_tab_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('tab_id')->index();
            $table->uuid('product_id')->nullable();
            $table->string('description', 500);
            $table->decimal('quantity', 15, 3);
            $table->decimal('unit_price', 15, 2);
            $table->string('notes', 300)->nullable();
            // pending (na fila), preparing, ready, delivered, cancelled; item fora da cozinha já entra delivered
            $table->string('kitchen_status', 12)->default('pending');
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->foreign('tab_id')->references('id')->on('pdv_tabs')->cascadeOnDelete();
        });
        Schema::table('products', fn (Blueprint $t) => $t->boolean('kitchen')->default(false));
        Schema::table('pdv_settings', fn (Blueprint $t) => $t->decimal('service_fee_percent', 5, 2)->default(0));
    }

    public function down(): void
    {
        Schema::table('pdv_settings', fn (Blueprint $t) => $t->dropColumn('service_fee_percent'));
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn('kitchen'));
        Schema::dropIfExists('pdv_tab_items');
        Schema::dropIfExists('pdv_tabs');
    }
};
