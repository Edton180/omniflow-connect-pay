<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Conciliação bancária: as linhas do extrato do banco (arquivo OFX) de cada conta, e a qual
 * lançamento do sistema cada uma corresponde. Valor com sinal: positivo entrou, negativo saiu.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_bank_lines', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->uuid('account_id');
            $t->string('fitid', 120);
            $t->date('date');
            $t->decimal('amount', 12, 2);
            $t->string('description', 200);
            $t->string('status', 10)->default('pending'); // pending | matched | ignored
            $t->uuid('transaction_id')->nullable();
            $t->boolean('created_here')->default(false); // o lançamento nasceu desta linha (desfazer apaga)
            $t->uuid('reconciled_by')->nullable();
            $t->timestamp('reconciled_at')->nullable();
            $t->timestamps();
            $t->unique(['account_id', 'fitid']);
            $t->index(['account_id', 'status', 'date']);
            $t->index('transaction_id');
            $t->foreign('account_id')->references('id')->on('finance_accounts')->onDelete('cascade');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('finance_bank_lines');
    }
};
