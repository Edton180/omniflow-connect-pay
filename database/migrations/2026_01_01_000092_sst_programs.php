<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 2b: programas e documentos da empresa atendida (PGR, PGRTR, PAE,
 * declaração de ausência de risco e levantamento preliminar de perigos), com versões. Ao emitir,
 * o servidor congela uma cópia do inventário de riscos e do plano de ação no documento.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_programs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->string('kind', 12); // pgr, pgrtr, pae, ausencia, preliminar
            $table->string('title', 200);
            $table->unsignedSmallInteger('version')->default(1);
            $table->string('status', 10)->default('draft'); // draft, issued, canceled
            $table->date('valid_from')->nullable();
            $table->date('valid_until')->nullable();
            $table->uuid('responsible_id')->nullable(); // profissional que assina
            $table->json('sections')->nullable();       // [{title, body}] textos editáveis do documento
            $table->json('snapshot')->nullable();       // riscos e ações congelados na emissão
            $table->uuid('previous_id')->nullable();    // versão anterior (renovação)
            $table->text('revision_note')->nullable();  // o que mudou nesta versão
            $table->timestamp('issued_at')->nullable();
            $table->uuid('issued_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_programs');
    }
};
