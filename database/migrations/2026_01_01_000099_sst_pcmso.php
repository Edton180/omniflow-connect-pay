<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 3a: catálogo de exames, regras do PCMSO (que exame, para quem e
 * quando), exames feitos por funcionário com o próximo vencimento e o ASO.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_exams', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 160);
            $table->string('esocial_code', 8)->nullable(); // tabela 27 do eSocial
            $table->string('kind', 12)->default('complementar'); // clinico, complementar
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_exam_rules', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('exam_id');
            $table->uuid('role_id')->nullable(); // vazio: todos os cargos
            $table->uuid('ghe_id')->nullable();  // vazio: todos os GHE
            $table->boolean('on_admission')->default(true);
            $table->boolean('on_return')->default(false);
            $table->boolean('on_change')->default(false);
            $table->boolean('on_dismissal')->default(false);
            $table->unsignedSmallInteger('periodic_months')->nullable(); // vazio: sem periódico
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_asos', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->string('kind', 12); // admissional, periodico, retorno, mudanca, demissional, monitoracao
            $table->date('exam_date');
            $table->uuid('doctor_id')->nullable();
            $table->string('result', 16)->nullable(); // apto, inapto, apto_restricao
            $table->text('restrictions')->nullable();
            $table->string('status', 10)->default('draft'); // draft, issued
            $table->json('snapshot')->nullable(); // empresa, funcionário, riscos e exames na emissão
            $table->timestamp('issued_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_employee_exams', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('exam_id');
            $table->uuid('aso_id')->nullable()->index();
            $table->date('performed_at');
            $table->string('result', 10)->nullable(); // normal, alterado
            $table->date('next_due')->nullable(); // calculado pelo PCMSO
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_employee_exams');
        Schema::dropIfExists('sst_asos');
        Schema::dropIfExists('sst_exam_rules');
        Schema::dropIfExists('sst_exams');
    }
};
