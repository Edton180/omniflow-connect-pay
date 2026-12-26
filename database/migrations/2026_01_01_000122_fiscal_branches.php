<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Fiscal avançado, parte 3. Filial com CNPJ próprio: a loja pode ter a própria configuração fiscal
 * (CNPJ, IE, endereço, CSC e numeração). Sem store_id é a da matriz, que vale para as demais lojas.
 * fiscal_numbers passa a saber de qual configuração saiu o número, para cada CNPJ ter a sua sequência.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fiscal_config', function (Blueprint $t) {
            $t->uuid('store_id')->nullable()->after('tenant_id');
            // O índice novo começa por tenant_id e segura a chave estrangeira antes de o antigo sair.
            $t->unique(['tenant_id', 'store_id'], 'fiscal_config_tenant_store_key');
        });
        Schema::table('fiscal_config', function (Blueprint $t) {
            $t->dropUnique('fiscal_config_tenant_id_key');
            $t->foreign('store_id', 'fiscal_config_store_id_fkey')->references('id')->on('stores')->onDelete('cascade');
        });
        Schema::table('fiscal_numbers', function (Blueprint $t) {
            $t->uuid('config_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('fiscal_numbers', function (Blueprint $t) {
            $t->dropIndex(['config_id']);
            $t->dropColumn('config_id');
        });
        DB::table('fiscal_config')->whereNotNull('store_id')->delete();
        Schema::table('fiscal_config', function (Blueprint $t) {
            $t->dropForeign('fiscal_config_store_id_fkey');
            $t->unique(['tenant_id'], 'fiscal_config_tenant_id_key');
        });
        Schema::table('fiscal_config', function (Blueprint $t) {
            $t->dropUnique('fiscal_config_tenant_store_key');
            $t->dropColumn('store_id');
        });
    }
};
