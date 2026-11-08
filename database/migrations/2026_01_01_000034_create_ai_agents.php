<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Agentes de IA do chatbot (conversa com histórico, base de conhecimento e passagem para um
 * atendente) e o uso da IA por empresa, que conta o limite das chaves do sistema.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('ai_agents')) {
            Schema::create('ai_agents', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->string('name');
                $table->text('instructions')->nullable();
                $table->string('model')->nullable();
                $table->json('channel_ids')->nullable();
                $table->uuid('handoff_queue_id')->nullable();
                $table->text('handoff_message')->nullable();
                $table->text('handoff_keywords')->nullable();
                $table->unsignedSmallInteger('max_replies')->default(10);
                $table->boolean('use_knowledge')->default(true);
                $table->decimal('temperature', 4, 2)->default(0.4);
                $table->boolean('is_active')->default(true);
                $table->dateTime('created_at', 6)->nullable();
                $table->dateTime('updated_at', 6)->nullable();
            });
        }
        Schema::table('ai_usage_logs', function (Blueprint $table) {
            if (! Schema::hasColumn('ai_usage_logs', 'tenant_id')) {
                $table->uuid('tenant_id')->nullable()->after('id');
                $table->boolean('shared_key')->default(false)->after('tenant_id');
                $table->index(['tenant_id', 'shared_key', 'created_at'], 'idx_ai_usage_tenant_shared');
            }
        });
        Schema::table('ticket_ai_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('ticket_ai_sessions', 'agent_id')) {
                $table->uuid('agent_id')->nullable();
                $table->unsignedSmallInteger('ai_replies')->default(0);
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_agents');
        Schema::table('ai_usage_logs', function (Blueprint $table) {
            if (Schema::hasColumn('ai_usage_logs', 'tenant_id')) {
                $table->dropIndex('idx_ai_usage_tenant_shared');
                $table->dropColumn(['tenant_id', 'shared_key']);
            }
        });
        Schema::table('ticket_ai_sessions', function (Blueprint $table) {
            if (Schema::hasColumn('ticket_ai_sessions', 'agent_id')) {
                $table->dropColumn(['agent_id', 'ai_replies']);
            }
        });
    }
};
