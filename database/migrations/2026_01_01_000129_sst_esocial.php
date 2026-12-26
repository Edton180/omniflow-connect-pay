<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 8: eventos de SST do eSocial (S-2210 CAT, S-2220 ASO, S-2221 toxicológico,
 * S-2240 condições ambientais e S-3000 exclusão). XML no leiaute oficial, assinatura com o certificado A1,
 * envio em lotes, consulta do recibo, retificação e link de leitura para o contador.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_esocial_config', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->unique();
            $table->unsignedTinyInteger('environment')->default(2); // 1 produção, 2 produção restrita (testes)
            $table->text('certificate')->nullable(); // .pfx criptografado com a chave do sistema
            $table->text('cert_password')->nullable(); // criptografada
            $table->string('cert_holder', 255)->nullable();
            $table->string('cert_document', 14)->nullable(); // CNPJ ou CPF do titular (transmissor)
            $table->timestamp('cert_valid_to')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_esocial_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->nullable()->index();
            $table->string('event', 6); // S-2210, S-2220, S-2221, S-2240, S-3000
            $table->string('source_table', 40)->nullable();
            $table->uuid('source_id')->nullable()->index();
            $table->string('event_id', 36);
            $table->unsignedTinyInteger('ind_retif')->default(1);
            $table->uuid('original_id')->nullable(); // evento retificado ou excluído
            $table->string('receipt', 23)->nullable(); // número do recibo do eSocial
            $table->json('data')->nullable(); // informações completadas na tela (ex.: códigos da CAT)
            $table->longText('xml')->nullable(); // sem assinatura; assina na hora de enviar ou baixar
            $table->string('status', 10)->default('ready'); // ready, error, sent, accepted, rejected, replaced, excluded
            $table->json('errors')->nullable();
            $table->string('protocol', 40)->nullable();
            $table->unsignedTinyInteger('environment')->default(2);
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->index(['tenant_id', 'status']);
        });
        Schema::table('sst_companies', function (Blueprint $table) {
            $table->string('esocial_key', 64)->nullable()->unique(); // sha256 do link de leitura do contador
        });
        Schema::table('sst_employees', function (Blueprint $table) {
            $table->string('esocial_category', 3)->nullable(); // categoria do eSocial, quando não há matrícula
        });
    }

    public function down(): void
    {
        Schema::table('sst_employees', fn (Blueprint $t) => $t->dropColumn('esocial_category'));
        Schema::table('sst_companies', fn (Blueprint $t) => $t->dropUnique(['esocial_key']));
        Schema::table('sst_companies', fn (Blueprint $t) => $t->dropColumn('esocial_key'));
        Schema::dropIfExists('sst_esocial_events');
        Schema::dropIfExists('sst_esocial_config');
    }
};
