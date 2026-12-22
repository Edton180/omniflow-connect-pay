<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * NFS-e pelo emissor nacional (Sefin Nacional), com o mesmo certificado A1 da
 * emissão direta: inscrição municipal, código de tributação nacional do serviço,
 * código municipal opcional, alíquota do ISS (fora do Simples) e a série e o
 * próximo número da DPS. A chave da NFS-e tem 50 números (a da NF-e, 44).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->string('inscricao_municipal', 20)->nullable();
            $table->string('nfse_ctribnac', 6)->nullable();
            $table->string('nfse_ctribmun', 3)->nullable();
            $table->decimal('nfse_aliquota_iss', 5, 2)->nullable();
            $table->integer('serie_nfse')->nullable();
            $table->integer('numero_nfse')->nullable();
        });
        Schema::table('fiscal_numbers', function (Blueprint $table) {
            $table->string('chave', 50)->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->dropColumn(['inscricao_municipal', 'nfse_ctribnac', 'nfse_ctribmun', 'nfse_aliquota_iss', 'serie_nfse', 'numero_nfse']);
        });
    }
};
