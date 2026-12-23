<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Separação de pedidos: a venda vai para a fila de separação, alguém bipa os itens
 * e o pedido fica separado (com quem separou, quando e o que foi bipado).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_orders', function (Blueprint $t) {
            $t->string('picking_status', 12)->nullable(); // pending | picking | done
            $t->dateTime('picking_requested_at')->nullable();
            $t->dateTime('picked_at')->nullable();
            $t->uuid('picked_by')->nullable();
            $t->json('picking')->nullable();
            $t->index(['tenant_id', 'picking_status']);
        });
    }

    public function down(): void
    {
        Schema::table('service_orders', function (Blueprint $t) {
            $t->dropIndex(['tenant_id', 'picking_status']);
            $t->dropColumn(['picking_status', 'picking_requested_at', 'picked_at', 'picked_by', 'picking']);
        });
    }
};
