<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Revenda: como o parceiro recebe dos clientes dele.
 *  - own_gateway: no gateway do próprio parceiro (a taxa da plataforma sai da carteira pré-paga);
 *  - split: no gateway da plataforma, que separa na hora a parte do parceiro (partner_split_accounts).
 * partner_fee_percent é a taxa da plataforma (definida pelo super admin).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('partner_payout_mode', 20)->default('own_gateway');
            $table->json('partner_split_accounts')->nullable();
            $table->decimal('partner_fee_percent', 5, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['partner_payout_mode', 'partner_split_accounts', 'partner_fee_percent']);
        });
    }
};
