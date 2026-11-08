<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * WhatsApp Flows (formulários dentro do WhatsApp oficial): os Flows criados no construtor do
 * OmniFlow e as respostas enviadas pelos clientes.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('waba_flows')) {
            Schema::create('waba_flows', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                $table->uuid('channel_id');
                $table->string('meta_flow_id')->nullable();
                $table->string('name');
                $table->json('categories')->nullable();
                $table->string('status', 30)->default('DRAFT');
                $table->json('definition')->nullable();
                $table->json('flow_json')->nullable();
                $table->json('validation_errors')->nullable();
                $table->text('preview_url')->nullable();
                $table->string('cta', 30)->nullable();
                $table->text('body')->nullable();
                $table->dateTime('synced_at', 6)->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->dateTime('updated_at', 6)->useCurrent();
                $table->index(['tenant_id', 'channel_id'], 'waba_flows_tenant_channel_idx');
                $table->index(['meta_flow_id'], 'waba_flows_meta_idx');
            });
        }

        if (! Schema::hasTable('waba_flow_responses')) {
            Schema::create('waba_flow_responses', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id');
                $table->uuid('flow_id')->nullable();
                $table->uuid('channel_id');
                $table->uuid('contact_id')->nullable();
                $table->uuid('ticket_id')->nullable();
                $table->uuid('message_id')->nullable();
                $table->string('flow_token')->nullable();
                $table->json('response');
                $table->dateTime('created_at', 6)->useCurrent();
                $table->index(['flow_id', 'created_at'], 'waba_flow_responses_flow_idx');
                $table->index(['tenant_id', 'created_at'], 'waba_flow_responses_tenant_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('waba_flow_responses');
        Schema::dropIfExists('waba_flows');
    }
};
