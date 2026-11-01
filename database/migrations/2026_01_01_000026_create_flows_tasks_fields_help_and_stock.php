<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Etapa 6: construtor de fluxos, tarefas, campos personalizados de contato,
 * central de ajuda pública, webhooks de saída e controle de estoque do PDV.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('flows', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name');
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(false);
            $table->string('trigger_type')->default('keyword');
            $table->text('trigger_value')->nullable();
            $table->json('channel_ids')->nullable();
            $table->json('nodes')->nullable();
            $table->json('edges')->nullable();
            $table->integer('execution_count')->default(0);
            $table->integer('priority')->default(0);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });

        Schema::create('flow_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('flow_id');
            $table->uuid('ticket_id')->index();
            $table->uuid('contact_id')->nullable();
            $table->string('current_node')->nullable();
            $table->string('status')->default('running');
            $table->json('variables')->nullable();
            $table->dateTime('resume_at', 6)->nullable();
            $table->integer('steps')->default(0);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['status', 'resume_at']);
            $table->foreign('flow_id')->references('id')->on('flows')->cascadeOnDelete();
            $table->foreign('ticket_id')->references('id')->on('tickets')->cascadeOnDelete();
        });

        Schema::create('tasks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('title');
            $table->text('description')->nullable();
            $table->dateTime('due_at', 6)->nullable();
            $table->string('status')->default('pending');
            $table->string('priority')->default('medium');
            $table->uuid('assigned_to')->nullable()->index();
            $table->uuid('created_by')->nullable();
            $table->uuid('contact_id')->nullable();
            $table->uuid('ticket_id')->nullable();
            $table->uuid('lead_id')->nullable();
            $table->dateTime('completed_at', 6)->nullable();
            $table->dateTime('reminded_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['status', 'due_at']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $table->foreign('contact_id')->references('id')->on('contacts')->nullOnDelete();
            $table->foreign('ticket_id')->references('id')->on('tickets')->nullOnDelete();
        });

        Schema::create('contact_fields', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('key', 60);
            $table->string('label');
            $table->string('type')->default('text');
            $table->json('options')->nullable();
            $table->boolean('required')->default(false);
            $table->integer('position')->default(0);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'key']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });

        Schema::table('contacts', function (Blueprint $table) {
            $table->json('custom_fields')->nullable();
        });

        Schema::create('help_articles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('title');
            $table->string('slug');
            $table->string('category')->nullable();
            $table->text('summary')->nullable();
            $table->longText('body')->nullable();
            $table->boolean('is_published')->default(false);
            $table->integer('views')->default(0);
            $table->integer('position')->default(0);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'slug']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });

        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('help_center_enabled')->default(false);
            $table->string('help_center_title')->nullable();
        });

        Schema::table('webhook_configs', function (Blueprint $table) {
            $table->string('gateway')->nullable()->change();
            $table->string('name')->nullable();
            $table->json('events')->nullable();
            $table->integer('last_status')->nullable();
            $table->text('last_error')->nullable();
            $table->dateTime('last_sent_at', 6)->nullable();
        });

        Schema::table('service_orders', function (Blueprint $table) {
            $table->uuid('created_by')->nullable();
            $table->dateTime('cancelled_at', 6)->nullable();
            $table->text('cancel_reason')->nullable();
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('product_id')->index();
            $table->uuid('store_id')->nullable();
            $table->uuid('service_order_id')->nullable();
            $table->string('type');
            $table->decimal('quantity', 12, 3);
            $table->decimal('balance_after', 12, 3)->nullable();
            $table->text('reason')->nullable();
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $table->foreign('product_id')->references('id')->on('products')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_movements');
        Schema::table('service_orders', fn (Blueprint $t) => $t->dropColumn(['created_by', 'cancelled_at', 'cancel_reason']));
        Schema::table('webhook_configs', fn (Blueprint $t) => $t->dropColumn(['name', 'events', 'last_status', 'last_error', 'last_sent_at']));
        Schema::table('tenants', fn (Blueprint $t) => $t->dropColumn(['help_center_enabled', 'help_center_title']));
        Schema::dropIfExists('help_articles');
        Schema::table('contacts', fn (Blueprint $t) => $t->dropColumn('custom_fields'));
        Schema::dropIfExists('contact_fields');
        Schema::dropIfExists('tasks');
        Schema::dropIfExists('flow_sessions');
        Schema::dropIfExists('flows');
    }
};
