<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * CRM: abas do painel editáveis (renomear, esconder e criar abas que mostram as etapas escolhidas).
 * Vazio: Em aberto, Ganhos, Perdidos e Todos, como antes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('crm_pipelines', function (Blueprint $table) {
            $table->json('status_tabs')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('crm_pipelines', function (Blueprint $table) {
            $table->dropColumn('status_tabs');
        });
    }
};
