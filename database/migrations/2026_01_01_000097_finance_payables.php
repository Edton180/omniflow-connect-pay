<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Financeiro, parte 1: contas a pagar, contas fixas do mês, categorias de receita e despesa
 * e o aviso de vencimento no WhatsApp do dono. Ver docs/pdv/financeiro.md.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_categories', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('name', 80);
            $t->string('kind', 10); // income | expense
            $t->string('color', 20)->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->index(['tenant_id', 'kind']);
        });

        Schema::create('finance_recurring', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('description', 200);
            $t->string('supplier_name', 150)->nullable();
            $t->uuid('category_id')->nullable();
            $t->decimal('amount', 12, 2);
            $t->unsignedTinyInteger('day_of_month');
            $t->boolean('is_active')->default(true);
            $t->string('last_month', 7)->nullable(); // AAAA-MM da última conta gerada
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->index(['tenant_id', 'is_active']);
        });

        Schema::create('accounts_payable', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('tenant_id');
            $t->string('description', 200);
            $t->string('supplier_name', 150)->nullable();
            $t->uuid('category_id')->nullable();
            $t->decimal('amount', 12, 2);
            $t->date('due_date');
            $t->string('status', 20)->default('pending'); // pending | paid | cancelled
            $t->dateTime('paid_at')->nullable();
            $t->decimal('paid_amount', 12, 2)->nullable();
            $t->string('payment_method', 30)->nullable();
            $t->string('document', 120)->nullable(); // número da nota, boleto ou Pix copia e cola
            $t->unsignedSmallInteger('installment_number')->default(1);
            $t->unsignedSmallInteger('total_installments')->default(1);
            $t->uuid('group_id')->nullable();
            $t->uuid('recurring_id')->nullable();
            $t->text('notes')->nullable();
            $t->uuid('created_by')->nullable();
            $t->timestamps();
            $t->index(['tenant_id', 'status', 'due_date']);
            $t->unique(['recurring_id', 'due_date']);
            $t->foreign('tenant_id')->references('id')->on('tenants')->onDelete('cascade');
        });

        Schema::create('finance_settings', function (Blueprint $t) {
            $t->uuid('tenant_id')->primary();
            $t->boolean('alert_whatsapp')->default(true);
            $t->unsignedTinyInteger('alert_days')->default(1);
            $t->date('last_alert_date')->nullable();
            $t->timestamps();
        });

        Schema::table('accounts_receivable', function (Blueprint $t) {
            $t->uuid('category_id')->nullable()->after('description');
        });
    }

    public function down(): void
    {
        Schema::table('accounts_receivable', fn (Blueprint $t) => $t->dropColumn('category_id'));
        Schema::dropIfExists('finance_settings');
        Schema::dropIfExists('accounts_payable');
        Schema::dropIfExists('finance_recurring');
        Schema::dropIfExists('finance_categories');
    }
};
