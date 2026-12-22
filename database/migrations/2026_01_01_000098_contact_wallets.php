<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Carteiras de clientes:
 * - tenants.wallet_mode: single (um dono por contato, contacts.owner_id) ou multiple (um dono por fila).
 * - tenants.wallet_auto: none, first_ticket (quem assume o 1º atendimento vira dono) ou won (quem ganha o negócio no CRM).
 * - tenants.wallet_months: prazo da carteira (1 a 12 meses; 0 = sem prazo).
 * - tenants.wallet_restrict: atendente só vê os contatos da carteira dele (e os sem dono).
 * - contacts.owner_until: fim do prazo da carteira única.
 * - contact_wallets: carteira múltipla (contato × fila × atendente).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('wallet_mode', 16)->default('single');
            $table->string('wallet_auto', 16)->default('none');
            $table->unsignedTinyInteger('wallet_months')->default(0);
            $table->boolean('wallet_restrict')->default(false);
        });
        Schema::table('contacts', function (Blueprint $table) {
            $table->timestamp('owner_until')->nullable();
        });
        Schema::create('contact_wallets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('contact_id');
            $table->uuid('queue_id');
            $table->uuid('user_id')->index();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
            $table->unique(['contact_id', 'queue_id']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            $table->foreign('contact_id')->references('id')->on('contacts')->cascadeOnDelete();
            $table->foreign('queue_id')->references('id')->on('queues')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_wallets');
        Schema::table('contacts', function (Blueprint $table) {
            $table->dropColumn('owner_until');
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['wallet_mode', 'wallet_auto', 'wallet_months', 'wallet_restrict']);
        });
    }
};
