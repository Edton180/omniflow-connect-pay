<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Financeiro, parte 3: multa e juros das parcelas em atraso e a taxa da maquininha por forma,
 * bandeira e número de parcelas (descontada no fechamento do caixa).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_card_fees', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('method', 20); // credit | debit
            $t->string('brand', 40)->nullable(); // null = todas as bandeiras
            $t->unsignedTinyInteger('installments_from')->default(1);
            $t->unsignedTinyInteger('installments_to')->default(1);
            $t->decimal('percent', 5, 2)->default(0);
            $t->decimal('fixed_amount', 8, 2)->default(0);
            $t->timestamps();
            $t->index(['tenant_id', 'method']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
        });

        Schema::table('finance_settings', function (Blueprint $t) {
            $t->decimal('late_fee_percent', 5, 2)->default(0);
            $t->decimal('late_interest_percent', 5, 2)->default(0); // ao mês, proporcional aos dias
        });
    }

    public function down(): void
    {
        Schema::table('finance_settings', fn (Blueprint $t) => $t->dropColumn(['late_fee_percent', 'late_interest_percent']));
        Schema::dropIfExists('finance_card_fees');
    }
};
