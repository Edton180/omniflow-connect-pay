<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Orçamentos do PDV: número por empresa, versões (a nova substitui a anterior), validade,
 * envio ao cliente no WhatsApp e conversão em venda no caixa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pdv_quotes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->uuid('store_id')->nullable();
            $t->unsignedInteger('number');
            $t->unsignedInteger('version')->default(1);
            $t->uuid('created_by')->nullable();
            $t->string('seller_name')->nullable();
            $t->uuid('contact_id')->nullable();
            $t->string('contact_name')->nullable();
            $t->string('title');
            $t->decimal('total', 12, 2)->default(0);
            $t->date('valid_until')->nullable();
            $t->text('notes')->nullable();
            $t->longText('state');
            $t->string('status', 20)->default('open');
            $t->uuid('order_id')->nullable();
            $t->dateTime('sent_at', 6)->nullable();
            $t->dateTime('created_at', 6)->useCurrent()->nullable();
            $t->dateTime('updated_at', 6)->useCurrent()->nullable();
            $t->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $t->index(['tenant_id', 'status']);
            $t->index(['tenant_id', 'number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pdv_quotes');
    }
};
