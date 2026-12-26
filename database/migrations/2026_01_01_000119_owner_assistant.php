<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Assistente do dono no WhatsApp: o administrador manda #resumo, #saldo, #contas… para o WhatsApp da
 * empresa e recebe os números na hora. Opcional: resumo do dia todo dia no horário escolhido.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('finance_settings', function (Blueprint $t) {
            $t->boolean('assistant_whatsapp')->default(true);
            $t->boolean('daily_summary')->default(false);
            $t->unsignedTinyInteger('daily_summary_hour')->default(19);
            $t->date('last_summary_date')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('finance_settings', fn (Blueprint $t) => $t->dropColumn(['assistant_whatsapp', 'daily_summary', 'daily_summary_hour', 'last_summary_date']));
    }
};
