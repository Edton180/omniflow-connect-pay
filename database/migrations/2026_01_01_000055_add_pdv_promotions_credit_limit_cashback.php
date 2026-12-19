<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV, rodada 4 (comparação com GestãoClick, TOTVS Supermercados e scripts de PDV):
 * - promoções no produto: oferta por período (promo_price/promo_start/promo_end),
 *   atacarejo (wholesale_price a partir de wholesale_min_qty) e leve X pague Y (take_qty/pay_qty);
 * - limite de crédito do cliente para carnê, boleto e crédito da loja (contacts.credit_limit);
 * - limite de desconto por operador, em % da venda (pdv_permissions.max_discount_percent);
 * - comissão do vendedor, em % das vendas (pdv_permissions.commission_percent);
 * - cashback da empresa (pdv_settings), creditado como crédito da loja (customer_credits, kind = cashback).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $t) {
            $t->decimal('promo_price', 15, 2)->nullable();
            $t->date('promo_start')->nullable();
            $t->date('promo_end')->nullable();
            $t->decimal('wholesale_price', 15, 2)->nullable();
            $t->decimal('wholesale_min_qty', 15, 3)->nullable();
            $t->unsignedInteger('take_qty')->nullable();
            $t->unsignedInteger('pay_qty')->nullable();
        });
        Schema::table('contacts', fn (Blueprint $t) => $t->decimal('credit_limit', 12, 2)->nullable());
        Schema::table('pdv_permissions', function (Blueprint $t) {
            $t->decimal('max_discount_percent', 5, 2)->nullable();
            $t->decimal('commission_percent', 5, 2)->nullable();
        });
        Schema::table('customer_credits', fn (Blueprint $t) => $t->string('kind', 20)->nullable());
        Schema::create('pdv_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->unique();
            $table->decimal('cashback_percent', 5, 2)->default(0);
            $table->decimal('cashback_min_purchase', 12, 2)->default(0);
            $table->boolean('cashback_notify')->default(false);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pdv_settings');
        Schema::table('customer_credits', fn (Blueprint $t) => $t->dropColumn('kind'));
        Schema::table('pdv_permissions', fn (Blueprint $t) => $t->dropColumn(['max_discount_percent', 'commission_percent']));
        Schema::table('contacts', fn (Blueprint $t) => $t->dropColumn('credit_limit'));
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn(['promo_price', 'promo_start', 'promo_end', 'wholesale_price', 'wholesale_min_qty', 'take_qty', 'pay_qty']));
    }
};
