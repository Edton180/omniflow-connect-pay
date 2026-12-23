<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Produção e formação de preço. Ficha técnica (o que vai em cada produto fabricado), ordens de
 * produção (baixam os insumos e dão entrada no produto pronto com o custo apurado) e os
 * percentuais padrão da formação de preço da empresa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_recipes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->uuid('product_id');
            $t->uuid('component_id');
            $t->decimal('quantity', 12, 3);
            $t->index(['tenant_id', 'product_id']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
            $t->foreign('product_id')->references('id')->on('products')->onDelete('cascade');
            $t->foreign('component_id')->references('id')->on('products')->onDelete('cascade');
        });
        Schema::create('production_orders', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->unsignedInteger('number');
            $t->uuid('product_id');
            $t->uuid('store_id')->nullable();
            $t->decimal('quantity', 12, 3);
            $t->string('status', 12)->default('planned'); // planned | done | cancelled
            $t->json('components')->nullable(); // o que foi baixado, com o custo de cada insumo
            $t->decimal('unit_cost', 12, 4)->nullable();
            $t->text('notes')->nullable();
            $t->uuid('created_by')->nullable();
            $t->uuid('finished_by')->nullable();
            $t->dateTime('finished_at')->nullable();
            $t->timestamps();
            $t->unique(['tenant_id', 'number']);
            $t->index(['tenant_id', 'status']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
            $t->foreign('product_id')->references('id')->on('products')->onDelete('cascade');
        });
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->json('pricing')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->dropColumn('pricing');
        });
        Schema::dropIfExists('production_orders');
        Schema::dropIfExists('product_recipes');
    }
};
