<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Caixa (PDV):
 * - pix_key / pix_name / pix_city: chave Pix da empresa para o QR Code do caixa (Pix conferido no celular),
 *   com o valor da venda na tela ou fixo, impresso no balcão;
 * - shortcuts: teclas de atalho escolhidas pela empresa (ação => tecla F1 a F12). Vazio = padrão.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->string('pix_key', 77)->nullable();
            $t->string('pix_name', 25)->nullable();
            $t->string('pix_city', 15)->nullable();
            $t->text('shortcuts')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->dropColumn(['pix_key', 'pix_name', 'pix_city', 'shortcuts']);
        });
    }
};
