<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Fluxos, parte 1: opções do gatilho (palavra exata ou contida na mensagem, anúncios escolhidos)
 * e a origem de anúncio da primeira mensagem do atendimento.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('flows', function (Blueprint $t) {
            $t->json('trigger_options')->nullable();
        });
        Schema::table('tickets', function (Blueprint $t) {
            $t->json('ad_referral')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('flows', fn (Blueprint $t) => $t->dropColumn('trigger_options'));
        Schema::table('tickets', fn (Blueprint $t) => $t->dropColumn('ad_referral'));
    }
};
