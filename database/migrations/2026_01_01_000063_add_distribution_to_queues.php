<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Distribuição automática por fila: "manual" (quem aceitar primeiro), "round_robin" (rodízio entre
 * os atendentes online) ou "least_busy" (quem tem menos atendimentos abertos), com limite opcional.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('queues', function (Blueprint $table) {
            $table->string('distribution_mode', 20)->default('manual');
            $table->unsignedInteger('max_tickets_per_agent')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('queues', function (Blueprint $table) {
            $table->dropColumn(['distribution_mode', 'max_tickets_per_agent']);
        });
    }
};
