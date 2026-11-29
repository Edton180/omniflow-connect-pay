<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TEF do PDV: maquininhas e pinpads cadastrados (tef_terminals) e o histórico de
 * cada transação (tef_transactions), que é prova fiscal e nunca é apagado.
 * Ver docs/pdv/tef.md.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('tef_terminals')) {
            Schema::create('tef_terminals', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('store_id')->nullable()->index();
                $table->string('name', 120);
                $table->string('provider', 40);
                $table->string('external_id', 120)->nullable();
                $table->json('credentials')->nullable();
                $table->json('settings')->nullable();
                $table->boolean('is_active')->default(true);
                $table->dateTime('last_seen_at', 6)->nullable();
                $table->text('last_error')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->dateTime('updated_at', 6)->useCurrent()->nullable();
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
                $table->index(['tenant_id', 'is_active']);
            });
        }

        if (! Schema::hasTable('tef_transactions')) {
            Schema::create('tef_transactions', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->uuid('terminal_id')->index();
                $table->uuid('service_order_id')->nullable()->index();
                $table->uuid('cash_register_id')->nullable()->index();
                $table->uuid('parent_id')->nullable()->index();
                $table->string('kind', 20)->default('sale');
                $table->string('status', 20)->default('pending');
                $table->string('method', 20)->nullable();
                $table->decimal('amount', 12, 2)->default(0);
                $table->unsignedSmallInteger('installments')->default(1);
                $table->string('nsu', 40)->nullable();
                $table->string('host_nsu', 40)->nullable();
                $table->string('authorization_code', 40)->nullable();
                $table->string('brand', 40)->nullable();
                $table->string('card_last4', 4)->nullable();
                $table->string('acquirer', 60)->nullable();
                $table->string('terminal_serial', 60)->nullable();
                $table->boolean('simulated')->default(false);
                $table->text('message')->nullable();
                $table->text('receipt_customer')->nullable();
                $table->text('receipt_merchant')->nullable();
                $table->json('provider_payload')->nullable();
                $table->string('provider_reference', 120)->nullable()->index();
                $table->string('idempotency_key', 80)->nullable();
                $table->decimal('fee_amount', 12, 2)->nullable();
                $table->decimal('net_amount', 12, 2)->nullable();
                $table->date('settlement_date')->nullable();
                $table->dateTime('started_at', 6)->nullable();
                $table->dateTime('finished_at', 6)->nullable();
                $table->dateTime('settled_at', 6)->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->dateTime('updated_at', 6)->useCurrent()->nullable();
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
                $table->foreign('terminal_id')->references('id')->on('tef_terminals')->cascadeOnDelete();
                $table->unique(['tenant_id', 'idempotency_key']);
                $table->index(['tenant_id', 'status']);
                $table->index(['terminal_id', 'created_at']);
            });
        }

        // Permissão do PDV: lançar cartão sem a maquininha quando ela está fora do ar.
        if (Schema::hasTable('pdv_permissions') && ! Schema::hasColumn('pdv_permissions', 'can_card_without_tef')) {
            Schema::table('pdv_permissions', function (Blueprint $table) {
                $table->boolean('can_card_without_tef')->default(false);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('tef_transactions');
        Schema::dropIfExists('tef_terminals');
        if (Schema::hasColumn('pdv_permissions', 'can_card_without_tef')) {
            Schema::table('pdv_permissions', function (Blueprint $table) {
                $table->dropColumn('can_card_without_tef');
            });
        }
    }
};
