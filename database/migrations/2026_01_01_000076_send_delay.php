<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tempo de segurança do envio (Configurações da empresa):
 * - tenants.send_delay_seconds: segundos de espera antes de a mensagem do atendente ir ao canal (0 = desligado).
 * - tenants.send_delay_group: junta textos seguidos do mesmo atendente numa única mensagem.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->unsignedSmallInteger('send_delay_seconds')->default(0);
            $table->boolean('send_delay_group')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['send_delay_seconds', 'send_delay_group']);
        });
    }
};
