<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menus de voz das ligações (fase 7c): a API WhatsApp BOB atende a ligação recebida e toca a
 * saudação enquanto a equipe não atende; sem atendente no tempo de espera (ou fora do horário)
 * toca a mensagem de indisponível, desliga e manda a mensagem na conversa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('call_menus', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 80);
            $table->text('greeting_text')->nullable();
            $table->text('greeting_audio_url')->nullable();
            $table->text('unavailable_text')->nullable();
            $table->text('unavailable_audio_url')->nullable();
            $table->unsignedSmallInteger('wait_seconds')->default(45);
            $table->text('chat_message')->nullable(); // mandada na conversa quando ninguém atende
            $table->timestamps();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::table('calls', function (Blueprint $table) {
            $table->string('menu_state', 12)->nullable(); // greeting (tocando a saudação), unavailable (ninguém atendeu)
        });
    }

    public function down(): void
    {
        Schema::table('calls', function (Blueprint $table) {
            $table->dropColumn('menu_state');
        });
        Schema::dropIfExists('call_menus');
    }
};
