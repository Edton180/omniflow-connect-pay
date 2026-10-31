<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * O ticket passa a guardar o canal exato por onde a conversa chegou. Antes só
 * havia o tipo ("whatsapp", "telegram"...) e, com dois números de WhatsApp na
 * mesma empresa, a resposta podia sair pelo número errado (ou não sair).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->uuid('channel_id')->nullable()->after('contact_id');
            $table->foreign('channel_id', 'tickets_channel_id_fkey')->references('id')->on('channels')->nullOnDelete();
            $table->index(['contact_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropForeign('tickets_channel_id_fkey');
            $table->dropIndex(['contact_id', 'status']);
            $table->dropColumn('channel_id');
        });
    }
};
