<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Fila de eventos de tempo real: cada gravação em tickets, mensagens, presença,
 * digitação, chat interno e canais vira um evento que as telas buscam a cada
 * poucos segundos (/api/realtime). Eventos antigos são apagados pela rotina
 * "realtime:prune".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('realtime_events', function (Blueprint $table) {
            $table->id();
            $table->string('table_name', 64);
            $table->string('event', 10);
            $table->uuid('tenant_id')->nullable();
            $table->json('record')->nullable();
            $table->json('old_record')->nullable();
            $table->timestamp('created_at', 6)->useCurrent();
            $table->index(['table_name', 'id']);
            $table->index(['tenant_id', 'id']);
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('realtime_events');
    }
};
