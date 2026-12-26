<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Disparos em massa, fase 6: rascunho, aprovação antes do envio, níveis de permissão por
 * usuário, dias e horários de envio com prazo final, arquivamento, funil (entregue, lida,
 * respondida) e público vindo de planilha com variáveis por destinatário.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            $table->timestamp('archived_at')->nullable();
            $table->uuid('approved_by')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->string('review_note', 500)->nullable();
            $table->json('send_days')->nullable(); // 0 = domingo ... 6 = sábado; vazio: todos os dias
            $table->string('send_from', 5)->nullable(); // HH:MM no fuso da empresa
            $table->string('send_until', 5)->nullable();
            $table->timestamp('ends_at')->nullable(); // prazo final: o que não saiu até lá não sai mais
            $table->string('source', 20)->nullable(); // contacts ou sheet
        });
        Schema::table('broadcast_recipients', function (Blueprint $table) {
            $table->timestamp('replied_at')->nullable();
            $table->json('variables')->nullable(); // colunas da planilha: {{coluna}} na mensagem
            $table->index('waba_message_id');
            $table->index(['contact_id', 'sent_at']);
        });
        Schema::table('profiles', function (Blueprint $table) {
            $table->string('campaign_access', 10)->nullable(); // full, creator ou none; vazio: padrão do papel
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('broadcast_approval')->default(false); // campanhas de quem só cria passam por aprovação
        });
    }

    public function down(): void
    {
        Schema::table('broadcast_campaigns', fn (Blueprint $table) => $table->dropColumn([
            'archived_at', 'approved_by', 'approved_at', 'review_note', 'send_days', 'send_from', 'send_until', 'ends_at', 'source',
        ]));
        Schema::table('broadcast_recipients', function (Blueprint $table) {
            $table->dropIndex(['waba_message_id']);
            $table->dropIndex(['contact_id', 'sent_at']);
            $table->dropColumn(['replied_at', 'variables']);
        });
        Schema::table('profiles', fn (Blueprint $table) => $table->dropColumn('campaign_access'));
        Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn('broadcast_approval'));
    }
};
