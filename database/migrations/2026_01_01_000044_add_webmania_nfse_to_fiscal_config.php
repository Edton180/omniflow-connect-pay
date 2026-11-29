<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * NFS-e da Webmania: é outra API no mesmo provedor (2.0, com Bearer), então ela
 * tem token próprio e classe de imposto própria. Ver docs/pdv/nota-fiscal.md.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->string('webmania_nfse_token')->nullable();
            $table->string('webmania_nfse_classe_imposto')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->dropColumn(['webmania_nfse_token', 'webmania_nfse_classe_imposto']);
        });
    }
};
