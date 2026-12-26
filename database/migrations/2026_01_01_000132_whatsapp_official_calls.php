<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Ligações pelo WhatsApp oficial (fase 7a): a chamada guarda de onde veio (BOB ou API oficial),
 * a descrição de mídia (SDP) mandada pela Meta para o navegador, a gravação e a transcrição.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('calls', function (Blueprint $table) {
            $table->string('provider', 10)->nullable(); // bob, meta; vazio: bob
            $table->text('remote_sdp')->nullable(); // oferta (recebida) ou resposta (feita) da Meta
            $table->text('recording_url')->nullable();
            $table->json('transcript')->nullable(); // [{speaker, text, start}]
        });
    }

    public function down(): void
    {
        Schema::table('calls', function (Blueprint $table) {
            $table->dropColumn(['provider', 'remote_sdp', 'recording_url', 'transcript']);
        });
    }
};
