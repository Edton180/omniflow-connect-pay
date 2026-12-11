<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Reforma tributária do consumo (CBS e IBS, LC 214/2025): o que a calculadora
 * oficial da Receita Federal precisa para estimar os impostos de cada venda.
 * Ver docs/pdv/reforma-tributaria.md.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            // simples_nacional, simples_nacional_regular (Simples que recolhe CBS/IBS por fora),
            // lucro_presumido, lucro_real ou mei. Vazio = ainda não informado.
            $table->string('regime_tributario')->nullable();
            // Código IBGE do município da loja (7 números): é o local da operação no cálculo.
            $table->string('codigo_municipio_ibge', 7)->nullable();
            // Alíquotas nominais (%), exigidas pela calculadora a partir de 2027.
            // Em 2026 ela usa as alíquotas de teste oficiais e estes campos são ignorados.
            $table->decimal('aliquota_cbs', 7, 4)->nullable();
            $table->decimal('aliquota_ibs_uf', 7, 4)->nullable();
            $table->decimal('aliquota_ibs_mun', 7, 4)->nullable();
            // Classificação tributária padrão de CBS/IBS para produtos sem uma própria.
            $table->string('cclass_trib_padrao', 10)->nullable();
        });

        Schema::table('products', function (Blueprint $table) {
            // Classificação tributária de CBS/IBS (cClassTrib, 6 números). O CST são os 3 primeiros.
            $table->string('cclass_trib', 10)->nullable();
            // Nomenclatura Brasileira de Serviços, para serviços (9 números).
            $table->string('nbs', 20)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->dropColumn([
                'regime_tributario', 'codigo_municipio_ibge', 'aliquota_cbs', 'aliquota_ibs_uf',
                'aliquota_ibs_mun', 'cclass_trib_padrao',
            ]);
        });
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['cclass_trib', 'nbs']);
        });
    }
};
