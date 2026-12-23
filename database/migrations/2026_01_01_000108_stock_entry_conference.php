<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Conferência por bipagem na entrada de mercadoria: o que era esperado (nota ou pedido),
 * o que foi bipado e quem conferiu ficam guardados na própria entrada.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_entries', function (Blueprint $t) {
            $t->json('conference')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('stock_entries', function (Blueprint $t) {
            $t->dropColumn('conference');
        });
    }
};
