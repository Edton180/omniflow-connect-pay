<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * - pdv_settings.status_actions: por situação do pedido/OS, se avisa o cliente sozinho e com qual mensagem;
 * - pdv_quotes.billed_orders: vendas geradas pelo orçamento (faturamento em partes).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pdv_settings', fn (Blueprint $t) => $t->text('status_actions')->nullable());
        Schema::table('pdv_quotes', fn (Blueprint $t) => $t->text('billed_orders')->nullable());
    }

    public function down(): void
    {
        Schema::table('pdv_settings', fn (Blueprint $t) => $t->dropColumn('status_actions'));
        Schema::table('pdv_quotes', fn (Blueprint $t) => $t->dropColumn('billed_orders'));
    }
};
