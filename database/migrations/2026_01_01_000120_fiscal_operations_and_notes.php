<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Fiscal avançado, parte 1. Naturezas de operação (o "porquê" da nota: devolução de compra, remessa,
 * transferência…, com CFOP, finalidade e se mexe no estoque) e notas avulsas: NF-e que não nasce de
 * uma venda do PDV.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fiscal_operations', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('name', 60);
            $t->string('kind', 20)->default('other'); // purchase_return | shipment | shipment_return | transfer | bonus | sale_return | other
            $t->char('direction', 1)->default('1'); // 1 saída, 0 entrada
            $t->char('purpose', 1)->default('1'); // 1 normal, 4 devolução
            $t->string('cfop_internal', 4);
            $t->string('cfop_interstate', 4)->nullable();
            $t->string('cst', 4)->nullable(); // CST/CSOSN usado nos itens (vazio = o do produto)
            $t->string('stock', 4)->default('none'); // none | out | in
            $t->boolean('needs_reference')->default(false);
            $t->text('notes')->nullable(); // texto padrão das informações complementares
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->index(['tenant_id', 'is_active']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
        });

        Schema::create('fiscal_notes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->unsignedInteger('number');
            $t->uuid('operation_id');
            $t->uuid('store_id')->nullable();
            $t->uuid('contact_id')->nullable();
            $t->uuid('supplier_return_id')->nullable();
            $t->json('recipient'); // nome, documento e endereço
            $t->json('items');
            $t->json('refs')->nullable(); // chaves referenciadas
            $t->text('info')->nullable();
            $t->decimal('total', 14, 2)->default(0);
            $t->string('status', 12)->default('draft'); // draft | issued | cancelled
            $t->json('fiscal_data')->nullable();
            $t->boolean('stock_moved')->default(false);
            $t->uuid('created_by')->nullable();
            $t->timestamps();
            $t->unique(['tenant_id', 'number']);
            $t->index(['tenant_id', 'status']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
            $t->foreign('operation_id')->references('id')->on('fiscal_operations');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fiscal_notes');
        Schema::dropIfExists('fiscal_operations');
    }
};
