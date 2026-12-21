<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Quem vê o quê nos atendimentos:
 * - tenants.ticket_visibility: "all" (todos da empresa), "queues" (os seus, os das suas filas e os sem
 *   fila) ou "own" (os seus e os que esperam alguém aceitar nas suas filas). Administrador e
 *   supervisor sempre veem todos.
 * - user_channels: conexões (canais) que o usuário pode atender. Sem nenhuma, atende todas.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('ticket_visibility', 20)->default('all');
        });
        Schema::create('user_channels', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('user_id')->index();
            $table->uuid('channel_id')->index();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->unique(['user_id', 'channel_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_channels');
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn('ticket_visibility');
        });
    }
};
