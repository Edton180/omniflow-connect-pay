<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Gestão de revendedores pelo super admin:
 *  - tenants.partner_suspended_at: revenda suspensa (o parceiro vê o painel, mas não cria nem altera clientes).
 *  - tenants.partner_hold_status: situação do cliente antes de ser suspenso junto com a revenda (volta ao reativar).
 *  - tenants.partner_allowed_modules: módulos opcionais que o parceiro pode vender nos planos dele (ex.: ["sst"]).
 *  - tenants.partner_grace_days / partner_low_balance: prazo com carteira zerada e aviso de saldo baixo (vazio = padrão).
 *  - reseller_notes: anotações internas do super admin sobre o revendedor (o parceiro não vê).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            if (! Schema::hasColumn('tenants', 'partner_suspended_at')) {
                $table->dateTime('partner_suspended_at', 6)->nullable();
            }
            if (! Schema::hasColumn('tenants', 'partner_hold_status')) {
                $table->string('partner_hold_status', 20)->nullable();
            }
            if (! Schema::hasColumn('tenants', 'partner_allowed_modules')) {
                $table->text('partner_allowed_modules')->nullable();
            }
            if (! Schema::hasColumn('tenants', 'partner_grace_days')) {
                $table->unsignedSmallInteger('partner_grace_days')->nullable();
            }
            if (! Schema::hasColumn('tenants', 'partner_low_balance')) {
                $table->decimal('partner_low_balance', 12, 2)->nullable();
            }
        });
        if (! Schema::hasTable('reseller_notes')) {
            Schema::create('reseller_notes', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('tenant_id')->index();
                $table->text('body');
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent()->nullable();
                $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_notes');
        Schema::table('tenants', function (Blueprint $table) {
            foreach (['partner_suspended_at', 'partner_hold_status', 'partner_allowed_modules', 'partner_grace_days', 'partner_low_balance'] as $col) {
                if (Schema::hasColumn('tenants', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
