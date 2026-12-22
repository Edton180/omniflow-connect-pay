<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Mensagem agendada que dispara um fluxo do robô e que pode vir de um card do CRM. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scheduled_messages', function (Blueprint $table) {
            $table->uuid('flow_id')->nullable();
            $table->uuid('lead_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('scheduled_messages', function (Blueprint $table) {
            $table->dropIndex(['lead_id']);
            $table->dropColumn(['flow_id', 'lead_id']);
        });
    }
};
