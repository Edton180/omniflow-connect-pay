<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 4b: acidentes de trabalho com a CAT (Comunicação de Acidente de
 * Trabalho) e afastamentos do funcionário, base do painel de afastamentos e dos relatórios.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_accidents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->timestamp('occurred_at')->nullable();
            $table->string('kind', 10)->default('tipico'); // tipico, trajeto, doenca
            $table->string('cat_type', 12)->default('inicial'); // inicial, reabertura, obito
            $table->string('place', 255)->nullable();
            $table->text('description')->nullable();
            $table->string('body_part', 120)->nullable();
            $table->string('agent', 160)->nullable(); // agente causador
            $table->string('injury', 160)->nullable(); // natureza da lesão
            $table->string('cid', 8)->nullable();
            $table->boolean('death')->default(false);
            $table->boolean('removal')->default(false); // houve afastamento
            $table->string('witness', 160)->nullable();
            $table->string('hospital', 160)->nullable();
            $table->string('status', 8)->default('pending'); // pending, issued
            $table->string('cat_number', 30)->nullable();
            $table->date('cat_issued_at')->nullable();
            $table->uuid('task_id')->nullable(); // tarefa "Emitir CAT" com o prazo legal
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_leaves', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('accident_id')->nullable()->index();
            $table->string('reason', 20)->default('doenca'); // doenca, acidente_trabalho, doenca_ocupacional, acidente_trajeto, maternidade, outros
            $table->string('cid', 8)->nullable();
            $table->date('starts_on');
            $table->date('ends_on')->nullable(); // vazio: ainda afastado
            $table->unsignedInteger('days')->nullable(); // calculado pelo servidor quando há data de retorno
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_leaves');
        Schema::dropIfExists('sst_accidents');
    }
};
