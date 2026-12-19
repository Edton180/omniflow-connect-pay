<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PDV, rodada 6: delivery e retirada no balcão (referência: Sischef).
 * - pdv_delivery_zones: bairros/regiões com a taxa de entrega e o tempo previsto;
 * - pdv_deliveries: o andamento de cada pedido (a venda em si fica em service_orders);
 * - pdv_settings.delivery_channel_id / delivery_notify: por qual canal (qualquer API de WhatsApp
 *   conectada) o cliente recebe os avisos; vazio = o canal da última conversa dele.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pdv_delivery_zones', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 100);
            $table->decimal('fee', 15, 2)->default(0);
            $table->unsignedSmallInteger('minutes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::create('pdv_deliveries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('store_id')->nullable();
            $table->uuid('service_order_id')->unique();
            $table->string('kind', 10)->default('delivery'); // delivery, pickup
            // received, preparing, ready (pronto para retirar/sair), out (saiu), delivered, cancelled
            $table->string('status', 12)->default('received');
            $table->uuid('contact_id')->nullable();
            $table->string('customer_name', 120)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('address', 500)->nullable();
            $table->uuid('zone_id')->nullable();
            $table->string('zone_name', 100)->nullable();
            $table->decimal('delivery_fee', 15, 2)->default(0);
            $table->string('courier_name', 100)->nullable();
            $table->boolean('pay_on_delivery')->default(false);
            $table->string('payment_hint', 30)->nullable();
            $table->decimal('change_for', 15, 2)->nullable();
            $table->string('notes', 500)->nullable();
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->dateTime('delivered_at', 6)->nullable();
            $table->index(['tenant_id', 'status']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::table('pdv_settings', function (Blueprint $t) {
            $t->uuid('delivery_channel_id')->nullable();
            $t->boolean('delivery_notify')->default(true);
        });
    }

    public function down(): void
    {
        Schema::table('pdv_settings', fn (Blueprint $t) => $t->dropColumn(['delivery_channel_id', 'delivery_notify']));
        Schema::dropIfExists('pdv_deliveries');
        Schema::dropIfExists('pdv_delivery_zones');
    }
};
