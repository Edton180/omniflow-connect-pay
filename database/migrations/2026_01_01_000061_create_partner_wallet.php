<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Revenda, etapa 3: carteira pré-paga do parceiro.
 * No modo "meu gateway" a taxa da plataforma de cada fatura paga sai deste saldo.
 *  - tenants.partner_wallet_balance: saldo atual do parceiro;
 *  - tenants.partner_wallet_empty_since: desde quando o saldo está zerado (7 dias depois os clientes são suspensos);
 *  - tenants.wallet_suspended_status: o cliente foi suspenso pelo saldo do parceiro; guarda a situação de antes,
 *    que volta sozinha na recarga;
 *  - partner_wallet_entries: extrato (recarga, taxa e ajuste do super admin).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->decimal('partner_wallet_balance', 12, 2)->default(0);
            $table->dateTime('partner_wallet_empty_since', 6)->nullable();
            $table->string('wallet_suspended_status', 20)->nullable();
        });
        Schema::create('partner_wallet_entries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('kind', 20);
            $table->decimal('amount', 12, 2);
            $table->decimal('balance_after', 12, 2);
            $table->string('description')->nullable();
            $table->uuid('invoice_id')->nullable()->index();
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $table->unique(['invoice_id', 'kind']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('partner_wallet_entries');
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['partner_wallet_balance', 'partner_wallet_empty_since', 'wallet_suspended_status']);
        });
    }
};
