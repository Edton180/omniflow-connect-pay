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
        Schema::create('channels', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->string('type');
            $table->string('status')->default('inactive');
            $table->json('config')->default(DB::raw('(\'{}\')'))->nullable();
            $table->text('credentials_encrypted')->nullable();
            $table->boolean('is_default')->default(false)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->uuid('queue_id')->nullable();
            $table->json('business_hours')->default(DB::raw('(\'{}\')'))->nullable();
            $table->json('chatbot_config')->default(DB::raw('(\'{}\')'))->nullable();
            $table->index(['tenant_id', 'status'], 'idx_channels_tenant_status');
        });

        Schema::create('channel_configs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->nullable();
            $table->string('config_type');
            $table->text('api_url')->nullable();
            $table->text('api_key_encrypted')->nullable();
            $table->json('config')->default(DB::raw('(\'{}\')'))->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'config_type'], 'channel_configs_tenant_id_config_type_key');
        });

        Schema::create('channel_queues', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('channel_id');
            $table->uuid('queue_id');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['channel_id', 'queue_id'], 'channel_queues_channel_id_queue_id_key');
        });

        Schema::create('channel_menus', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('channel_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->integer('level')->default(1);
            $table->uuid('parent_menu_id')->nullable();
            $table->text('greeting_message')->nullable();
            $table->text('timeout_message')->nullable();
            $table->text('offline_message')->nullable();
            $table->integer('timeout_seconds')->default(60)->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->integer('position')->default(0)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['channel_id'], 'idx_channel_menus_channel');
        });

        Schema::create('menu_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('menu_id');
            $table->string('option_key');
            $table->text('option_label');
            $table->string('action_type');
            $table->uuid('target_id')->nullable();
            $table->json('target_data')->nullable();
            $table->integer('position')->default(0)->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['menu_id', 'option_key'], 'menu_items_menu_id_option_key_key');
            $table->index(['menu_id'], 'idx_menu_items_menu');
        });

        Schema::create('channel_sync_status', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('channel_id');
            $table->uuid('tenant_id');
            $table->string('sync_type')->default('messages');
            $table->boolean('is_syncing')->default(false)->nullable();
            $table->integer('progress')->default(0)->nullable();
            $table->integer('total_items')->default(0)->nullable();
            $table->integer('synced_items')->default(0)->nullable();
            $table->dateTime('last_synced_at', 6)->nullable();
            $table->dateTime('started_at', 6)->nullable();
            $table->dateTime('completed_at', 6)->nullable();
            $table->text('error_message')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['channel_id', 'sync_type'], 'channel_sync_status_channel_id_sync_type_key');
        });

        Schema::create('telegram_qr_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('channel_id');
            $table->uuid('tenant_id');
            $table->string('login_token');
            $table->text('qr_code_url');
            $table->dateTime('expires_at', 6);
            $table->string('status')->default('pending');
            $table->string('bot_token')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['channel_id'], 'idx_telegram_qr_sessions_channel');
            $table->index(['status'], 'idx_telegram_qr_sessions_status');
        });

        Schema::create('waba_templates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('channel_id');
            $table->string('template_id');
            $table->string('template_name');
            $table->string('language')->default('pt_BR');
            $table->text('category')->default(DB::raw('(\'UTILITY\')'));
            $table->string('status')->default('PENDING');
            $table->json('components')->default(DB::raw('(\'[]\')'))->nullable();
            $table->text('rejected_reason')->nullable();
            $table->dateTime('last_synced_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['channel_id', 'template_name', 'language'], 'waba_templates_channel_id_template_name_language_key');
        });

        Schema::create('twilio_templates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('channel_id');
            $table->string('template_sid');
            $table->text('friendly_name');
            $table->string('language')->nullable();
            $table->json('types')->nullable();
            $table->json('variables')->nullable();
            $table->dateTime('date_created', 6)->nullable();
            $table->dateTime('date_updated', 6)->nullable();
            $table->dateTime('last_synced_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->unique(['channel_id', 'template_sid'], 'twilio_templates_channel_id_template_sid_key');
        });

        Schema::create('pre_chat_forms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('channel_id');
            $table->uuid('tenant_id');
            $table->json('fields')->default(DB::raw('(\'[]\')'));
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['channel_id'], 'idx_pre_chat_forms_channel_id');
            $table->index(['tenant_id'], 'idx_pre_chat_forms_tenant_id');
        });

        Schema::create('webhook_configs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->nullable();
            $table->string('gateway');
            $table->text('webhook_url');
            $table->string('webhook_token');
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'gateway'], 'webhook_configs_tenant_id_gateway_key');
        });

        Schema::create('webhook_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('gateway');
            $table->string('event_type');
            $table->string('event_id')->nullable();
            $table->json('payload');
            $table->text('signature')->nullable();
            $table->string('status')->default('pending');
            $table->integer('retry_count')->default(0);
            $table->dateTime('last_retry_at', 6)->nullable();
            $table->text('error_message')->nullable();
            $table->dateTime('processed_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['status', 'created_at'], 'idx_webhook_logs_status');
            $table->index(['gateway', 'event_id'], 'idx_webhook_logs_gateway_event');
        });

        Schema::create('n8n_configs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('webhook_url');
            $table->string('api_key')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->json('triggers')->default(DB::raw('(\'{"new_ticket": true, "new_message": true, "status_change": true}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id'], 'n8n_configs_tenant_id_key');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('n8n_configs');
        Schema::dropIfExists('webhook_logs');
        Schema::dropIfExists('webhook_configs');
        Schema::dropIfExists('pre_chat_forms');
        Schema::dropIfExists('twilio_templates');
        Schema::dropIfExists('waba_templates');
        Schema::dropIfExists('telegram_qr_sessions');
        Schema::dropIfExists('channel_sync_status');
        Schema::dropIfExists('menu_items');
        Schema::dropIfExists('channel_menus');
        Schema::dropIfExists('channel_queues');
        Schema::dropIfExists('channel_configs');
        Schema::dropIfExists('channels');
    }
};
