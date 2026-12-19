<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV, rodada 6: cardápio digital por QR Code na mesa.
 * - products.show_in_menu: o produto aparece no cardápio público;
 * - pdv_settings.menu_enabled / menu_token: liga o cardápio e o código secreto do link (/cardapio/{token});
 * - pdv_menu_requests: pedidos feitos pelo cliente no celular, que o garçom confirma (entram na mesa) ou recusa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', fn (Blueprint $t) => $t->boolean('show_in_menu')->default(false));
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->boolean('menu_enabled')->default(false);
            $t->string('menu_token', 40)->nullable()->unique();
        });
        Schema::create('pdv_menu_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('store_id')->nullable();
            $table->string('table_number', 20);
            $table->string('customer_name', 80)->nullable();
            $table->json('items');
            $table->string('notes', 300)->nullable();
            $table->string('status', 12)->default('pending'); // pending, accepted, rejected
            $table->uuid('tab_id')->nullable();
            $table->uuid('handled_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id', 'status']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pdv_menu_requests');
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->dropUnique(['menu_token']);
            $t->dropColumn(['menu_enabled', 'menu_token']);
        });
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn('show_in_menu'));
    }
};
