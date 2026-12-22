<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * CRM: automações ao entrar na etapa (mensagem, sequência, tarefa, etiqueta) e follow-up automático
 * para o card parado na etapa sem resposta do cliente.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('crm_columns', function (Blueprint $table) {
            $table->json('automations')->nullable();
            $table->integer('follow_up_days')->nullable();
            $table->text('follow_up_message')->nullable();
        });
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->timestamp('stage_entered_at')->nullable();
            $table->timestamp('follow_up_at')->nullable();
        });
        DB::table('crm_leads')->update(['stage_entered_at' => DB::raw('updated_at')]);
    }

    public function down(): void
    {
        Schema::table('crm_leads', fn (Blueprint $table) => $table->dropColumn(['stage_entered_at', 'follow_up_at']));
        Schema::table('crm_columns', fn (Blueprint $table) => $table->dropColumn(['automations', 'follow_up_days', 'follow_up_message']));
    }
};
