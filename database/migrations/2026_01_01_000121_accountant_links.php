<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Fiscal avançado, parte 2. Espaço do contador: link só de leitura que a empresa manda ao contador
 * para baixar o pacote do mês (XMLs das notas, lista das notas e resumo do resultado). Guarda só o
 * hash do código; o código aparece uma vez, quando o link é criado.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('accountant_links', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('name', 120);
            $t->string('email', 190)->nullable();
            $t->char('token_hash', 64)->unique();
            $t->dateTime('expires_at')->nullable();
            $t->dateTime('revoked_at')->nullable();
            $t->dateTime('last_used_at')->nullable();
            $t->unsignedInteger('downloads')->default(0);
            $t->uuid('created_by')->nullable();
            $t->timestamps();
            $t->index('tenant_id');
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('accountant_links');
    }
};
