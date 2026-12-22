<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * CRM: prazo do card (calendário e alerta de atraso) e campos personalizados por empresa ou painel.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_fields', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('pipeline_id')->nullable()->constrained('crm_pipelines')->cascadeOnDelete(); // vazio = todos os painéis
            $table->string('label', 80);
            $table->string('type', 20)->default('text'); // text | number | date | select | checkbox
            $table->json('options')->nullable();
            $table->integer('position')->default(0);
            $table->timestamps();
            $table->index(['tenant_id', 'position']);
        });
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->date('due_date')->nullable();
            $table->json('custom')->nullable();
            $table->index(['tenant_id', 'due_date']);
        });
    }

    public function down(): void
    {
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->dropIndex(['tenant_id', 'due_date']);
            $table->dropColumn(['due_date', 'custom']);
        });
        Schema::dropIfExists('crm_fields');
    }
};
