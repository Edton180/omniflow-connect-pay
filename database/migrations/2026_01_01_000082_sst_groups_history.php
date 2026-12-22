<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 1b: grupo econômico e empresa contratante (terceirizada) na empresa
 * atendida, e histórico de unidade, setor, cargo e GHE do funcionário (gravado pelo servidor).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sst_companies', function (Blueprint $table) {
            $table->string('group_name', 120)->nullable()->after('trade_name');
            $table->uuid('contractor_company_id')->nullable()->after('group_name');
        });

        Schema::create('sst_employee_history', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('company_id');
            $table->uuid('unit_id')->nullable();
            $table->uuid('sector_id')->nullable();
            $table->uuid('role_id')->nullable();
            $table->uuid('ghe_id')->nullable();
            $table->date('started_at');
            $table->date('ended_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_employee_history');
        Schema::table('sst_companies', function (Blueprint $table) {
            $table->dropColumn(['group_name', 'contractor_company_id']);
        });
    }
};
