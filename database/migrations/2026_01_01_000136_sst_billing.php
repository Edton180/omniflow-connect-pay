<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 10b: contratos com as empresas atendidas e tabela de preços, pré-faturamento
 * mensal que vira conta a receber, proposta comercial aceita por link (mandado pelo WhatsApp) e centros de
 * custo do Financeiro (contas a pagar e a receber, lançamentos e contas fixas), com a DRE por centro de custo.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_cost_centers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 80);
            $table->string('code', 20)->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        foreach (['accounts_payable', 'accounts_receivable', 'finance_transactions', 'finance_recurring'] as $t) {
            Schema::table($t, function (Blueprint $table) {
                $table->uuid('cost_center_id')->nullable()->index();
            });
        }

        Schema::create('sst_contracts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->string('title', 160);
            $table->string('status', 12)->default('active'); // active, suspended, ended
            $table->decimal('monthly_fee', 12, 2)->default(0); // valor fixo por mês
            $table->decimal('price_per_life', 12, 2)->default(0); // por funcionário ativo no mês
            $table->unsignedInteger('min_lives')->default(0); // cobra ao menos estas vidas
            $table->date('starts_on');
            $table->date('ends_on')->nullable();
            $table->unsignedTinyInteger('billing_day')->default(1); // dia do faturamento (1 a 28)
            $table->unsignedSmallInteger('due_days')->default(10); // vencimento: dias depois do faturamento
            $table->uuid('category_id')->nullable(); // categoria de receita do Financeiro
            $table->uuid('cost_center_id')->nullable();
            $table->uuid('quote_id')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_contract_prices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('contract_id')->index();
            $table->string('kind', 10); // exam, program, training, other
            $table->uuid('exam_id')->nullable();
            $table->uuid('course_id')->nullable();
            $table->string('program_kind', 12)->nullable();
            $table->string('description', 160);
            $table->decimal('price', 12, 2);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_billings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('contract_id');
            $table->char('period', 7); // AAAA-MM
            $table->string('status', 10)->default('draft'); // draft, billed, canceled
            $table->json('items'); // [{kind, description, quantity, unit_price, total, ref_ids}]
            $table->decimal('total', 12, 2)->default(0);
            $table->date('due_date')->nullable();
            $table->uuid('receivable_id')->nullable();
            $table->uuid('billed_by')->nullable();
            $table->timestamp('billed_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['contract_id', 'period']);
        });
        Schema::create('sst_quotes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->nullable()->index(); // empresa já cadastrada ou criada no aceite
            $table->string('number', 20);
            $table->string('prospect_name', 160);
            $table->string('prospect_document', 20)->nullable();
            $table->string('contact_name', 120)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('email', 160)->nullable();
            $table->unsignedInteger('lives')->default(0);
            $table->decimal('monthly_fee', 12, 2)->default(0);
            $table->decimal('price_per_life', 12, 2)->default(0);
            $table->json('items'); // preços por exame, programa e treinamento, e serviços avulsos
            $table->decimal('monthly_total', 12, 2)->default(0); // estimativa do mês (fixo + vidas)
            $table->date('valid_until');
            $table->string('status', 10)->default('draft'); // draft, sent, accepted, rejected
            $table->char('public_hash', 64)->nullable()->unique(); // sha256 do link
            $table->timestamp('viewed_at')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->string('decided_name', 120)->nullable();
            $table->string('decided_ip', 45)->nullable();
            $table->string('reject_reason', 500)->nullable();
            $table->uuid('contract_id')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['sst_quotes', 'sst_billings', 'sst_contract_prices', 'sst_contracts'] as $t) {
            Schema::dropIfExists($t);
        }
        foreach (['accounts_payable', 'accounts_receivable', 'finance_transactions', 'finance_recurring'] as $t) {
            Schema::table($t, function (Blueprint $table) {
                $table->dropIndex(['cost_center_id']);
                $table->dropColumn('cost_center_id');
            });
        }
        Schema::dropIfExists('finance_cost_centers');
    }
};
