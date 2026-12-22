<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Consignado do PDV: mercadoria que sai com o cliente (revendedora, sacoleira) sem ser venda.
 * No acerto, o que voltou retorna ao estoque e o que foi vendido vira venda no caixa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pdv_consignments', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->uuid('store_id')->nullable();
            $t->unsignedInteger('number');
            $t->uuid('created_by')->nullable();
            $t->uuid('contact_id');
            $t->string('contact_name')->nullable();
            $t->longText('items');
            $t->decimal('total', 12, 2)->default(0);
            $t->date('due_date')->nullable();
            $t->text('notes')->nullable();
            $t->string('status', 20)->default('open');
            $t->uuid('order_id')->nullable();
            $t->decimal('sold_total', 12, 2)->default(0);
            $t->dateTime('settled_at')->nullable();
            $t->timestamps();
            $t->index(['tenant_id', 'status']);
            $t->unique(['tenant_id', 'number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pdv_consignments');
    }
};
