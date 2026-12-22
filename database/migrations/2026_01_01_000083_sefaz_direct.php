<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Emissão direta na SEFAZ, com o certificado A1 da própria empresa.
 *
 * O certificado e a senha ficam criptografados com a chave do sistema e nunca
 * saem do servidor (não estão no schema da API de dados). A numeração de cada nota
 * fica em fiscal_numbers: um número por venda e modelo, reaproveitado quando a
 * nota é reenviada, para não pular número nem emitir em duplicidade.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->longText('sefaz_certificado')->nullable();
            $table->text('sefaz_certificado_senha')->nullable();
            $table->string('certificado_titular', 255)->nullable();
            $table->timestamp('certificado_validade')->nullable();
            $table->integer('serie_nfe')->nullable();
            $table->integer('numero_nfe')->nullable();
            $table->decimal('aliquota_icms', 6, 2)->nullable();
        });

        Schema::create('fiscal_numbers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('order_id');
            $table->string('modelo', 8);
            $table->string('ambiente', 20);
            $table->integer('serie');
            $table->integer('numero');
            $table->string('cnf', 8);
            $table->string('tp_emis', 1)->default('1');
            $table->string('chave', 44)->nullable();
            $table->longText('xml')->nullable();
            $table->timestamps();
            $table->unique(['order_id', 'modelo', 'ambiente']);
            $table->unique(['tenant_id', 'modelo', 'ambiente', 'serie', 'numero']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fiscal_numbers');
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->dropColumn(['sefaz_certificado', 'sefaz_certificado_senha', 'certificado_titular', 'certificado_validade', 'serie_nfe', 'numero_nfe', 'aliquota_icms']);
        });
    }
};
