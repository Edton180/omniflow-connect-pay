<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Caixa (PDV):
 * - pdv_presales: pré-venda. O vendedor monta a venda (no celular, sem caixa aberto) e manda ao caixa,
 *   que retoma e recebe. state = a venda como está na tela (itens, cliente, desconto).
 * - pdv_discount_approvals: desconto acima do limite do operador, pedido ao gerente. Aprovado, vale
 *   uma vez, para o mesmo operador, até o valor aprovado, por 30 minutos.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pdv_presales', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id')->index();
            $t->uuid('store_id')->nullable();
            $t->uuid('created_by')->nullable();
            $t->string('seller_name')->nullable();
            $t->string('title');
            $t->string('contact_name')->nullable();
            $t->decimal('total', 12, 2)->default(0);
            $t->longText('state');
            $t->string('status', 20)->default('open');
            $t->uuid('taken_by')->nullable();
            $t->dateTime('taken_at', 6)->nullable();
            $t->dateTime('created_at', 6)->useCurrent()->nullable();
            $t->dateTime('updated_at', 6)->useCurrent()->nullable();
            $t->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $t->index(['tenant_id', 'status']);
        });
        Schema::create('pdv_discount_approvals', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id')->index();
            $t->uuid('requested_by');
            $t->string('requester_name')->nullable();
            $t->decimal('gross', 12, 2);
            $t->decimal('amount', 12, 2);
            $t->decimal('percent', 6, 2);
            $t->text('note')->nullable();
            $t->string('status', 20)->default('pending');
            $t->uuid('decided_by')->nullable();
            $t->string('decided_name')->nullable();
            $t->dateTime('decided_at', 6)->nullable();
            $t->dateTime('expires_at', 6);
            $t->uuid('used_order_id')->nullable();
            $t->dateTime('created_at', 6)->useCurrent()->nullable();
            $t->dateTime('updated_at', 6)->useCurrent()->nullable();
            $t->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $t->index(['tenant_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pdv_discount_approvals');
        Schema::dropIfExists('pdv_presales');
    }
};
