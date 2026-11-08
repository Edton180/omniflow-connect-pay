<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Chamadas de voz e vídeo do WhatsApp feitas e atendidas pelo navegador (canal API WhatsApp BOB).
 * Só os dados da chamada ficam aqui: o áudio e o vídeo passam em tempo real e não são gravados.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('calls')) {
            return;
        }
        Schema::create('calls', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('channel_id');
            $table->string('external_call_id', 128);
            $table->uuid('contact_id')->nullable();
            $table->uuid('ticket_id')->nullable();
            // Atendente com a chamada (o primeiro que atende fica com ela)
            $table->uuid('user_id')->nullable();
            // Pedido de transferência: o atendente indicado aceita no navegador dele
            $table->uuid('transfer_to')->nullable();
            $table->string('direction', 10); // inbound | outbound
            $table->boolean('is_video')->default(false);
            $table->string('status', 16); // ringing | connected | ended | missed | rejected | failed
            $table->string('reason', 64)->nullable();
            $table->string('phone', 32)->nullable();
            $table->string('contact_name')->nullable();
            $table->boolean('muted')->default(false);
            $table->boolean('camera')->default(false);
            $table->dateTime('started_at', 6);
            $table->dateTime('answered_at', 6)->nullable();
            $table->dateTime('ended_at', 6)->nullable();
            $table->integer('duration_seconds')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['channel_id', 'external_call_id'], 'calls_channel_external_unique');
            $table->index(['tenant_id', 'started_at'], 'calls_tenant_started_idx');
            $table->index(['tenant_id', 'status'], 'calls_tenant_status_idx');
            $table->index(['contact_id'], 'calls_contact_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('calls');
    }
};
