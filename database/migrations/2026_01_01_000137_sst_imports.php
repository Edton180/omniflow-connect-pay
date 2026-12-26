<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Segurança do Trabalho, fase 10c: pasta de importação de funcionários (tela e API para ERP e folha). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_imports', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->string('source', 10); // upload, api
            $table->string('file_name', 190);
            $table->string('format', 6); // csv, xlsx, xml, json
            $table->string('status', 10); // done, partial, error
            $table->unsignedInteger('total')->default(0);
            $table->unsignedInteger('created_count')->default(0);
            $table->unsignedInteger('updated_count')->default(0);
            $table->unsignedInteger('error_count')->default(0);
            $table->json('errors')->nullable();
            $table->string('file_path', 300)->nullable();
            $table->uuid('created_by')->nullable();
            $table->uuid('api_token_id')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->index(['tenant_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_imports');
    }
};
