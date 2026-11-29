<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segundo provedor de nota fiscal (Webmania), que é o que traz a contingência
 * offline da NFC-e: quando a SEFAZ cai, a nota sai com DANFE para entregar ao
 * cliente na hora e é transmitida depois. Ver docs/pdv/nota-fiscal.md.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->string('webmania_consumer_key')->nullable();
            $table->string('webmania_consumer_secret')->nullable();
            $table->string('webmania_access_token')->nullable();
            $table->string('webmania_access_token_secret')->nullable();
            // Classe de imposto cadastrada no painel da Webmania (carrega CFOP, CST e alíquotas)
            $table->string('webmania_classe_imposto')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->dropColumn([
                'webmania_consumer_key', 'webmania_consumer_secret', 'webmania_access_token',
                'webmania_access_token_secret', 'webmania_classe_imposto',
            ]);
        });
    }
};
