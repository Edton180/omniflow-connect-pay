<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 5: catálogo de EPI com o CA (Certificado de Aprovação) e a validade,
 * ficha de entrega com assinatura e selfie, devolução e troca periódica, e manutenção de EPC.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_ppe', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 160);
            $table->string('category', 20)->nullable(); // grupo do anexo I da NR-6
            $table->string('ca_number', 12)->nullable()->index();
            $table->date('ca_expires_on')->nullable();
            $table->string('ca_status', 30)->nullable(); // situação na base pública do CA
            $table->timestamp('ca_checked_at')->nullable();
            $table->string('manufacturer', 160)->nullable();
            $table->uuid('product_id')->nullable(); // produto do Estoque que dá baixa na entrega
            $table->unsignedInteger('replace_days')->nullable(); // troca periódica
            $table->boolean('shared')->default(false); // uso em rodízio
            $table->boolean('active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_ppe_deliveries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('ppe_id')->index();
            $table->unsignedInteger('quantity')->default(1);
            $table->string('reason', 10)->default('entrega'); // entrega, troca, perda, dano, rodizio
            $table->timestamp('delivered_at')->nullable();
            $table->string('ca_number', 12)->nullable(); // CA na data da entrega (fica na ficha)
            $table->date('ca_expires_on')->nullable();
            $table->date('next_change_on')->nullable();
            $table->string('signature_url', 500)->nullable();
            $table->string('photo_url', 500)->nullable();
            $table->string('geo', 60)->nullable();
            $table->timestamp('signed_at')->nullable();
            $table->timestamp('returned_at')->nullable();
            $table->string('return_reason', 12)->nullable(); // troca, desligamento, rodizio, dano, outros
            $table->boolean('returned_to_stock')->default(false);
            $table->boolean('stock_moved')->default(false);
            $table->uuid('stock_product_id')->nullable(); // produto que saiu do estoque (devolução volta para ele)
            $table->string('notes', 500)->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_epcs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('sector_id')->nullable();
            $table->string('name', 160);
            $table->string('location', 160)->nullable();
            $table->unsignedInteger('every_days')->nullable(); // manutenção periódica
            $table->date('last_done_on')->nullable();
            $table->date('next_due_on')->nullable(); // calculada pelo servidor
            $table->uuid('task_id')->nullable(); // tarefa da próxima manutenção
            $table->boolean('active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_epcs');
        Schema::dropIfExists('sst_ppe_deliveries');
        Schema::dropIfExists('sst_ppe');
    }
};
