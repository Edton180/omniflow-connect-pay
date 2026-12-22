<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 2c: inventário de máquinas e equipamentos (NR-12) da empresa
 * atendida e as não conformidades encontradas em cada uma, que viram ações do plano de ação.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_machines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('sector_id')->nullable();
            $table->string('name', 160);
            $table->string('kind', 80)->nullable();          // tipo: prensa, torno, serra...
            $table->string('manufacturer', 120)->nullable();
            $table->string('model', 120)->nullable();
            $table->string('serial_number', 80)->nullable();
            $table->unsignedSmallInteger('year')->nullable();
            $table->string('capacity', 80)->nullable();
            $table->string('energy', 40)->nullable();        // elétrica, hidráulica, pneumática...
            $table->string('location', 160)->nullable();
            $table->boolean('has_manual')->default(false);
            $table->boolean('operators_trained')->default(false);
            $table->date('inspected_at')->nullable();
            $table->string('status', 10)->default('adequate'); // adequate, pending (calculada), blocked (interditada)
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_machine_findings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('machine_id')->index();
            $table->string('topic', 24);                     // assunto da NR-12
            $table->text('description');
            $table->string('severity', 8)->default('medium'); // low, medium, high
            $table->string('status', 8)->default('open');    // open, fixed
            $table->uuid('action_id')->nullable();           // ação do plano que corrige
            $table->timestamp('fixed_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_machine_findings');
        Schema::dropIfExists('sst_machines');
    }
};
