<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 9: portais da empresa cliente e do funcionário (acesso por link ou código,
 * sem senha), documentos com versões (GED), conversa com a clínica e ligação entre contas do sistema.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_portal_access', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->nullable()->index(); // vazio: acesso da empresa cliente
            $table->string('kind', 10); // company, employee
            $table->string('name', 160); // quem usa o acesso
            $table->string('phone', 30)->nullable();
            $table->char('secret_hash', 64)->unique(); // sha256 do link ou do código; o segredo não fica guardado
            $table->string('hint', 8)->nullable(); // final do código, para a equipe reconhecer
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->nullable()->index();
            $table->uuid('group_id')->index(); // todas as versões do mesmo documento
            $table->unsignedInteger('version')->default(1);
            $table->string('title', 200);
            $table->string('category', 20)->default('documento'); // documento, laudo, contrato, atestado, aso_externo, outros
            $table->string('file_url', 500);
            $table->string('file_name', 200)->nullable();
            $table->unsignedBigInteger('size')->nullable();
            $table->boolean('share_company')->default(true);
            $table->boolean('share_employee')->default(false);
            $table->date('valid_until')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_portal_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->nullable()->index();
            $table->boolean('from_portal')->default(true);
            $table->string('author', 160);
            $table->text('body');
            $table->timestamp('read_at')->nullable();
            $table->timestamp('created_at', 6)->nullable()->useCurrent(6); // com microssegundos: mantém a ordem da conversa
        });
        Schema::create('sst_account_links', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index(); // clínica ou consultoria
            $table->uuid('company_id')->index(); // empresa atendida, no cadastro da clínica
            $table->uuid('client_tenant_id')->nullable()->index(); // conta da empresa cliente no sistema
            $table->char('invite_hash', 64)->nullable()->unique(); // sha256 do convite; some ao aceitar
            $table->string('status', 10)->default('pending'); // pending, active, revoked
            $table->timestamp('invite_expires_at')->nullable();
            $table->timestamp('linked_at')->nullable();
            $table->uuid('linked_by')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['sst_account_links', 'sst_portal_messages', 'sst_documents', 'sst_portal_access'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
