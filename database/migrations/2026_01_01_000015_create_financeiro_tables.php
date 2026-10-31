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
        Schema::create('plans', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->nullable();
            $table->text('name');
            $table->text('description')->nullable();
            $table->decimal('price', 10, 2);
            $table->string('currency')->default('BRL');
            $table->text('billing_period')->default(DB::raw('(\'monthly\')'));
            $table->integer('max_users')->nullable();
            $table->integer('max_tickets')->nullable();
            $table->json('features')->default(DB::raw('(\'[]\')'))->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });

        Schema::create('subscriptions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('plan_id');
            $table->string('status')->default('active');
            $table->dateTime('started_at', 6)->useCurrent()->nullable();
            $table->dateTime('expires_at', 6)->nullable();
            $table->string('payment_gateway')->nullable();
            $table->string('gateway_subscription_id')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id', 'status'], 'idx_subscriptions_tenant_status');
        });

        Schema::create('invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('subscription_id')->nullable();
            $table->decimal('amount', 15, 4);
            $table->string('currency')->default('BRL');
            $table->string('status')->default('pending');
            $table->dateTime('due_date', 6);
            $table->dateTime('paid_at', 6)->nullable();
            $table->uuid('payment_id')->nullable();
            $table->text('description')->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->text('proof_file_url')->nullable();
            $table->dateTime('proof_submitted_at', 6)->nullable();
            $table->index(['tenant_id'], 'idx_invoices_tenant_id');
            $table->index(['status'], 'idx_invoices_status');
            $table->index(['due_date'], 'idx_invoices_due_date');
            $table->index(['tenant_id', 'status', 'due_date'], 'idx_invoices_tenant_status');
            $table->index(['status', 'tenant_id'], 'idx_invoices_status_tenant');
        });

        Schema::create('invoice_notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('invoice_id')->nullable();
            $table->uuid('tenant_id')->nullable();
            $table->string('notification_type');
            $table->dateTime('sent_at', 6)->useCurrent()->nullable();
            $table->string('delivery_method');
            $table->string('status')->default('sent')->nullable();
            $table->text('error_message')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('subscription_id')->nullable();
            $table->decimal('amount', 10, 2);
            $table->string('currency')->default('BRL');
            $table->string('status')->default('pending');
            $table->string('payment_method')->nullable();
            $table->string('payment_gateway');
            $table->string('gateway_payment_id')->nullable();
            $table->json('gateway_response')->nullable();
            $table->dateTime('paid_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('refunded_at', 6)->nullable();
            $table->decimal('refund_amount', 10, 2)->nullable();
            $table->text('failure_reason')->nullable();
            $table->string('customer_email')->nullable();
            $table->text('customer_name')->nullable();
            $table->index(['tenant_id', 'status', 'created_at'], 'idx_payments_tenant_status');
            $table->index(['gateway_payment_id'], 'idx_payments_gateway_id');
        });

        Schema::create('payment_gateways', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->nullable();
            $table->string('gateway_name');
            $table->text('api_key_encrypted')->nullable();
            $table->boolean('is_active')->default(false)->nullable();
            $table->json('config')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'gateway_name'], 'payment_gateways_tenant_gateway_unique');
            $table->unique(['tenant_id', 'gateway_name'], 'payment_gateways_tenant_id_gateway_name_key');
        });

        Schema::create('gateway_customers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('gateway');
            $table->string('gateway_customer_id');
            $table->json('customer_data')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'gateway'], 'gateway_customers_tenant_id_gateway_key');
        });

        Schema::create('tenant_payment_connections', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('gateway_name');
            $table->text('api_key_encrypted')->nullable();
            $table->json('config')->default(DB::raw('(\'{}\')'))->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'gateway_name'], 'tenant_payment_connections_tenant_id_gateway_name_key');
        });

        Schema::create('checkout_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('invoice_id')->nullable();
            $table->string('gateway');
            $table->string('external_id')->nullable();
            $table->text('url')->nullable();
            $table->string('qr_code')->nullable();
            $table->string('status')->default('pending')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->dateTime('expires_at', 6)->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->text('error_message')->nullable();
            $table->integer('retry_count')->default(0)->nullable();
            $table->index(['invoice_id'], 'idx_checkout_sessions_invoice_id');
            $table->index(['external_id'], 'idx_checkout_sessions_external_id');
            $table->index(['status', 'created_at'], 'idx_checkout_sessions_status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('checkout_sessions');
        Schema::dropIfExists('tenant_payment_connections');
        Schema::dropIfExists('gateway_customers');
        Schema::dropIfExists('payment_gateways');
        Schema::dropIfExists('payments');
        Schema::dropIfExists('invoice_notifications');
        Schema::dropIfExists('invoices');
        Schema::dropIfExists('subscriptions');
        Schema::dropIfExists('plans');
    }
};
