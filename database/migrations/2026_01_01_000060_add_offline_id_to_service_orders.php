<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV, rodada 6: caixa sem internet. A venda feita sem conexão fica guardada no navegador com um código
 * próprio (offline_id) e é enviada quando a internet volta; o código impede que ela entre duas vezes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_orders', function (Blueprint $t) {
            $t->string('offline_id', 40)->nullable();
            $t->unique(['tenant_id', 'offline_id']);
        });
    }

    public function down(): void
    {
        Schema::table('service_orders', function (Blueprint $t) {
            $t->dropUnique(['tenant_id', 'offline_id']);
            $t->dropColumn('offline_id');
        });
    }
};
