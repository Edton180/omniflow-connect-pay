<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Estrutura gerada a partir do banco original e revisada para MySQL 8 / MariaDB 10.6.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('queues', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->string('color')->default('#8B5CF6')->nullable();
            $table->integer('sla_minutes')->default(30)->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->text('routing_message')->default(DB::raw('(\'Você foi direcionado para: {queue_name}\')'))->nullable();
            $table->uuid('last_assigned_agent_id')->nullable();
        });

        Schema::create('queue_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('queue_id');
            $table->uuid('user_id');
            $table->uuid('tenant_id');
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->unique(['queue_id', 'user_id'], 'queue_members_queue_id_user_id_key');
        });

        Schema::create('user_queues', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('queue_id');
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->string('role')->default('agent')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->boolean('can_takeover_ai')->default(false)->nullable();
            $table->unique(['user_id', 'queue_id'], 'user_queues_user_id_queue_id_key');
        });

        Schema::create('contacts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->string('phone')->nullable();
            $table->string('email')->nullable();
            $table->text('avatar_url')->nullable();
            $table->json('tags')->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->text('profile_picture_url')->nullable();
            $table->index(['tenant_id'], 'idx_contacts_tenant_id');
        });

        Schema::create('contact_notes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('contact_id');
            $table->uuid('tenant_id');
            $table->uuid('created_by');
            $table->text('content');
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['contact_id'], 'idx_contact_notes_contact_id');
            $table->index(['tenant_id'], 'idx_contact_notes_tenant_id');
            $table->index(['created_by'], 'idx_contact_notes_created_by');
        });

        Schema::create('tickets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('queue_id')->nullable();
            $table->uuid('contact_id');
            $table->uuid('assigned_to')->nullable();
            $table->string('status')->default('open')->nullable();
            $table->string('priority')->default('medium')->nullable();
            $table->string('channel');
            $table->text('last_message')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->dateTime('closed_at', 6)->nullable();
            $table->json('bot_state')->default(DB::raw('(\'{"step": "initial"}\')'))->nullable();
            $table->integer('evaluation_score')->nullable();
            $table->text('evaluation_feedback')->nullable();
            $table->dateTime('evaluated_at', 6)->nullable();
            $table->index(['evaluation_score'], 'idx_tickets_evaluation');
            $table->index(['tenant_id', 'status'], 'idx_tickets_tenant_status');
        });

        Schema::create('messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('ticket_id');
            $table->uuid('sender_id')->nullable();
            $table->uuid('contact_id')->nullable();
            $table->text('content');
            $table->text('media_url')->nullable();
            $table->string('media_type')->nullable();
            $table->boolean('is_from_contact')->default(false)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->string('status')->default('sent')->nullable();
            $table->bigInteger('telegram_message_id')->nullable();
            $table->dateTime('deleted_at', 6)->nullable();
            $table->boolean('is_private')->default(false)->nullable();
            $table->json('mentioned_users')->default(DB::raw('(\'[]\')'))->nullable();
            $table->string('external_message_id')->nullable();
            $table->string('external_channel')->nullable();
            $table->index(['telegram_message_id'], 'idx_messages_telegram_id');
            $table->index(['status'], 'idx_messages_status');
            $table->index(['ticket_id', 'created_at'], 'idx_messages_ticket_created');
            $table->index(['is_private'], 'idx_messages_is_private');
            $table->index(['external_message_id'], 'idx_messages_external_message_id');
            $table->index(['external_channel', 'external_message_id'], 'idx_messages_external_channel_message_id');
        });

        Schema::create('conversations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('channel_id');
            $table->uuid('contact_id');
            $table->uuid('ticket_id')->nullable();
            $table->string('external_user_id')->nullable();
            $table->string('state')->default('idle');
            $table->string('last_message_id')->nullable();
            $table->dateTime('last_message_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['channel_id', 'contact_id'], 'conversations_channel_id_contact_id_key');
            $table->index(['tenant_id', 'channel_id', 'state'], 'idx_conversations_state');
        });

        Schema::create('conversation_metadata', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('ticket_id');
            $table->uuid('channel_id');
            $table->uuid('contact_id');
            $table->uuid('menu_id')->nullable();
            $table->uuid('menu_item_id')->nullable();
            $table->text('user_choice')->nullable();
            $table->text('routed_to')->nullable();
            $table->text('routed_via')->nullable();
            $table->uuid('routed_target_id')->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->string('conversation_state')->nullable();
            $table->index(['ticket_id'], 'idx_conversation_metadata_ticket');
            $table->index(['contact_id'], 'idx_conversation_metadata_contact');
        });

        Schema::create('processed_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('channel_id');
            $table->string('message_id');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['channel_id', 'message_id'], 'processed_messages_channel_id_message_id_key');
        });

        Schema::create('ticket_metrics', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('ticket_id');
            $table->uuid('tenant_id');
            $table->uuid('agent_id')->nullable();
            $table->string('channel');
            $table->integer('first_response_time_seconds')->nullable();
            $table->integer('resolution_time_seconds')->nullable();
            $table->integer('wait_time_seconds')->nullable();
            $table->integer('message_count')->default(0)->nullable();
            $table->integer('agent_message_count')->default(0)->nullable();
            $table->integer('contact_message_count')->default(0)->nullable();
            $table->integer('transfer_count')->default(0)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('resolved_at', 6)->nullable();
            $table->index(['tenant_id'], 'idx_ticket_metrics_tenant');
            $table->index(['agent_id'], 'idx_ticket_metrics_agent');
            $table->index(['created_at'], 'idx_ticket_metrics_created');
            $table->index(['channel'], 'idx_ticket_metrics_channel');
        });

        Schema::create('ticket_ai_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('ticket_id');
            $table->uuid('tenant_id');
            $table->boolean('is_ai_active')->default(true)->nullable();
            $table->uuid('taken_over_by')->nullable();
            $table->dateTime('taken_over_at', 6)->nullable();
            $table->dateTime('returned_to_ai_at', 6)->nullable();
            $table->text('reason')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['ticket_id'], 'idx_ticket_ai_sessions_ticket');
            $table->index(['tenant_id'], 'idx_ticket_ai_sessions_tenant');
            $table->index(['is_ai_active'], 'idx_ticket_ai_sessions_active');
            $table->unique(['ticket_id'], 'idx_ticket_ai_sessions_unique_ticket');
        });

        Schema::create('quick_replies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('shortcut');
            $table->text('message');
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'shortcut'], 'quick_replies_tenant_id_shortcut_key');
        });

        Schema::create('internal_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('sender_id');
            $table->uuid('recipient_id');
            $table->uuid('tenant_id');
            $table->text('content');
            $table->text('media_url')->nullable();
            $table->string('media_type')->nullable();
            $table->dateTime('read_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->uuid('team_id')->nullable();
        });

        Schema::create('evaluations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('ticket_id');
            $table->uuid('contact_id');
            $table->uuid('agent_id')->nullable();
            $table->uuid('tenant_id');
            $table->integer('score');
            $table->text('feedback')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id'], 'idx_evaluations_tenant');
            $table->index(['agent_id'], 'idx_evaluations_agent');
            $table->index(['ticket_id'], 'idx_evaluations_ticket');
        });

        Schema::create('evaluation_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->boolean('enabled')->default(true)->nullable();
            $table->integer('rating_scale')->default(5)->nullable();
            $table->text('message_template')->default(DB::raw('(\'Como você avalia nosso atendimento?\')'))->nullable();
            $table->text('thank_you_message')->default(DB::raw('(\'Obrigado pela sua avaliação!\')'))->nullable();
            $table->boolean('auto_send_on_close')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id'], 'evaluation_settings_tenant_id_key');
        });

        Schema::create('broadcast_campaigns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('channel_id');
            $table->text('name');
            $table->text('message')->nullable();
            $table->text('media_url')->nullable();
            $table->string('media_type')->nullable();
            $table->text('template_name')->nullable();
            $table->json('template_params')->nullable();
            $table->json('contact_filter')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('scheduled_at', 6)->nullable();
            $table->dateTime('started_at', 6)->nullable();
            $table->dateTime('completed_at', 6)->nullable();
            $table->string('status')->default('draft');
            $table->integer('total_contacts')->default(0)->nullable();
            $table->integer('sent_count')->default(0)->nullable();
            $table->integer('delivered_count')->default(0)->nullable();
            $table->integer('read_count')->default(0)->nullable();
            $table->integer('failed_count')->default(0)->nullable();
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });

        Schema::create('broadcast_recipients', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('campaign_id');
            $table->uuid('contact_id');
            $table->string('status')->default('pending')->nullable();
            $table->dateTime('sent_at', 6)->nullable();
            $table->dateTime('delivered_at', 6)->nullable();
            $table->dateTime('read_at', 6)->nullable();
            $table->text('error_message')->nullable();
            $table->string('waba_message_id')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
        });

        Schema::create('automations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->string('trigger_type');
            $table->json('conditions')->default(DB::raw('(\'[]\')'));
            $table->json('actions')->default(DB::raw('(\'[]\')'));
            $table->integer('execution_count')->default(0)->nullable();
            $table->dateTime('last_executed_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id'], 'idx_automations_tenant_id');
            $table->index(['is_active'], 'idx_automations_is_active');
            $table->index(['trigger_type'], 'idx_automations_trigger_type');
        });

        Schema::create('appointments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('contact_id')->nullable();
            $table->uuid('user_id')->nullable();
            $table->text('title');
            $table->text('description')->nullable();
            $table->dateTime('start_time', 6);
            $table->dateTime('end_time', 6);
            $table->text('location')->nullable();
            $table->string('google_event_id')->nullable();
            $table->string('status')->default('scheduled');
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('appointments');
        Schema::dropIfExists('automations');
        Schema::dropIfExists('broadcast_recipients');
        Schema::dropIfExists('broadcast_campaigns');
        Schema::dropIfExists('evaluation_settings');
        Schema::dropIfExists('evaluations');
        Schema::dropIfExists('internal_messages');
        Schema::dropIfExists('quick_replies');
        Schema::dropIfExists('ticket_ai_sessions');
        Schema::dropIfExists('ticket_metrics');
        Schema::dropIfExists('processed_messages');
        Schema::dropIfExists('conversation_metadata');
        Schema::dropIfExists('conversations');
        Schema::dropIfExists('messages');
        Schema::dropIfExists('tickets');
        Schema::dropIfExists('contact_notes');
        Schema::dropIfExists('contacts');
        Schema::dropIfExists('user_queues');
        Schema::dropIfExists('queue_members');
        Schema::dropIfExists('queues');
    }
};
