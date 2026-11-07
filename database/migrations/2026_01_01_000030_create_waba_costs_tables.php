<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Custos do WhatsApp oficial: cada mensagem que a Meta informou a cobrança (uma linha por
 * mensagem, sem repetir nos status enviado/entregue/lido) e as configurações de preço,
 * limite de gastos e avisos de cada número.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('waba_message_costs')) {
            Schema::create('waba_message_costs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                $table->uuid('channel_id');
                $table->string('external_message_id');
                $table->string('category', 40);
                $table->boolean('billable')->default(true);
                $table->string('pricing_type', 40)->nullable();
                $table->string('pricing_model', 20)->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->unique(['external_message_id'], 'waba_message_costs_external_key');
                $table->index(['channel_id', 'created_at'], 'waba_message_costs_channel_created_idx');
                $table->index(['tenant_id', 'created_at'], 'waba_message_costs_tenant_created_idx');
            });
        }

        if (! Schema::hasTable('waba_cost_settings')) {
            Schema::create('waba_cost_settings', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                $table->uuid('channel_id');
                $table->string('currency', 3)->default('USD');
                $table->json('prices')->nullable();
                $table->decimal('monthly_budget', 12, 2)->nullable();
                $table->unsignedInteger('free_service_limit')->default(1000);
                $table->boolean('block_on_budget')->default(false);
                $table->json('alerts')->nullable();
                $table->json('analytics')->nullable();
                $table->dateTime('analytics_at', 6)->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->dateTime('updated_at', 6)->useCurrent();
                $table->unique(['channel_id'], 'waba_cost_settings_channel_key');
            });
        }

        Schema::table('broadcast_recipients', function (Blueprint $table) {
            if (! Schema::hasColumn('broadcast_recipients', 'send_mode')) {
                // text = dentro da janela de 24 h (mensagem livre), template = modelo aprovado
                $table->string('send_mode', 20)->nullable()->after('status');
            }
        });
    }

    public function down(): void
    {
        Schema::table('broadcast_recipients', function (Blueprint $table) {
            if (Schema::hasColumn('broadcast_recipients', 'send_mode')) {
                $table->dropColumn('send_mode');
            }
        });
        Schema::dropIfExists('waba_cost_settings');
        Schema::dropIfExists('waba_message_costs');
    }
};
