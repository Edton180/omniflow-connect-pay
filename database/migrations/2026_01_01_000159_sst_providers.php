<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho: rede credenciada (clínicas e laboratórios que fazem exames para a clínica),
 * tabela de preço de cada credenciado por exame, exame feito por credenciado com o custo, e o repasse do
 * mês lançado em Contas a pagar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_providers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 160);
            $table->string('document', 14)->nullable();
            $table->string('city', 80)->nullable();
            $table->string('state', 2)->nullable();
            $table->string('phone', 20)->nullable();
            $table->string('email', 160)->nullable();
            $table->string('address', 255)->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_provider_prices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('provider_id');
            $table->uuid('exam_id');
            $table->decimal('price', 10, 2)->default(0);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['provider_id', 'exam_id']);
        });

        Schema::create('sst_provider_payouts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('provider_id')->index();
            $table->string('period', 7);
            $table->unsignedInteger('exams')->default(0);
            $table->decimal('total', 12, 2)->default(0);
            $table->date('due_date')->nullable();
            $table->uuid('payable_id')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::table('sst_employee_exams', function (Blueprint $table) {
            $table->uuid('provider_id')->nullable()->index();
            $table->decimal('provider_cost', 10, 2)->nullable();
            $table->uuid('payout_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('sst_employee_exams', function (Blueprint $table) {
            $table->dropColumn(['provider_id', 'provider_cost', 'payout_id']);
        });
        Schema::dropIfExists('sst_provider_payouts');
        Schema::dropIfExists('sst_provider_prices');
        Schema::dropIfExists('sst_providers');
    }
};
