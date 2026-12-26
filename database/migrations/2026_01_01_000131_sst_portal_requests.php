<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 9: pedidos feitos pelos portais (cadastro de setor, cargo e funcionário,
 * agendamento de exame, atestado) que a clínica aprova; assinatura remota da entrega de EPI e código de
 * conferência do ASO.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_portal_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->nullable()->index();
            $table->string('kind', 12); // sector, role, employee, exam, atestado
            $table->json('payload');
            $table->string('file_url', 500)->nullable();
            $table->string('author', 160);
            $table->string('status', 10)->default('pending'); // pending, approved, rejected
            $table->string('reason', 500)->nullable();
            $table->uuid('record_id')->nullable(); // cadastro criado na aprovação
            $table->uuid('decided_by')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->index(['tenant_id', 'status']);
        });
        Schema::table('sst_ppe_deliveries', function (Blueprint $table) {
            $table->string('signed_via', 8)->nullable(); // painel ou portal
        });
        Schema::table('sst_asos', function (Blueprint $table) {
            $table->string('auth_code', 12)->nullable()->unique(); // conferência pública (/validar)
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_portal_requests');
        Schema::table('sst_ppe_deliveries', fn (Blueprint $t) => $t->dropColumn('signed_via'));
        Schema::table('sst_asos', function (Blueprint $t) {
            $t->dropUnique(['auth_code']);
            $t->dropColumn('auth_code');
        });
    }
};
