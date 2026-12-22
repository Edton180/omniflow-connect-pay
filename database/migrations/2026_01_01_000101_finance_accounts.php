<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Financeiro, parte 2: caixa e bancos. Contas financeiras (gaveta, banco, carteira), o extrato de
 * cada uma (entradas, saídas e transferências) e para onde vai o dinheiro do fechamento do PDV.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_accounts', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('name', 80);
            $t->string('kind', 10)->default('bank'); // cash | bank | other
            $t->decimal('opening_balance', 12, 2)->default(0);
            $t->boolean('is_default')->default(false);
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->index(['tenant_id', 'is_active']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
        });

        Schema::create('finance_transactions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->uuid('account_id');
            $t->date('date');
            $t->string('direction', 3); // in | out
            $t->decimal('amount', 12, 2);
            $t->string('description', 200);
            $t->uuid('category_id')->nullable();
            $t->string('source', 20)->default('manual'); // manual | transfer | payable | pdv_close
            $t->uuid('source_id')->nullable();
            $t->uuid('transfer_group')->nullable();
            $t->uuid('created_by')->nullable();
            $t->timestamps();
            $t->index(['account_id', 'date']);
            $t->index(['source', 'source_id']);
            $t->foreign('account_id')->references('id')->on('finance_accounts')->onDelete('cascade');
        });

        Schema::table('finance_settings', function (Blueprint $t) {
            $t->uuid('pdv_cash_account_id')->nullable();
            $t->uuid('pdv_bank_account_id')->nullable();
        });

        Schema::table('accounts_payable', function (Blueprint $t) {
            $t->uuid('account_id')->nullable()->after('payment_method');
        });
    }

    public function down(): void
    {
        Schema::table('accounts_payable', fn (Blueprint $t) => $t->dropColumn('account_id'));
        Schema::table('finance_settings', fn (Blueprint $t) => $t->dropColumn(['pdv_cash_account_id', 'pdv_bank_account_id']));
        Schema::dropIfExists('finance_transactions');
        Schema::dropIfExists('finance_accounts');
    }
};
