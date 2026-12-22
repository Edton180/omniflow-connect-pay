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
            $table->foreignUuid('flow_id')->nullable()->constrained('flows')->nullOnDelete();
            $table->foreignUuid('lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('scheduled_messages', function (Blueprint $table) {
            $table->dropConstrainedForeignId('flow_id');
            $table->dropConstrainedForeignId('lead_id');
        });
    }
};
