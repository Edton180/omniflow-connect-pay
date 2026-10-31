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
        Schema::create('crm_columns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->string('color')->default('#8B5CF6');
            $table->integer('position')->default(0);
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id', 'position'], 'crm_columns_tenant_id_position_key');
        });

        Schema::create('crm_leads', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('column_id');
            $table->uuid('contact_id')->nullable();
            $table->uuid('ticket_id')->nullable();
            $table->text('name');
            $table->string('email')->nullable();
            $table->string('phone')->nullable();
            $table->integer('position')->default(0);
            $table->text('notes')->nullable();
            $table->decimal('value', 10, 2)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id', 'column_id'], 'idx_crm_leads_tenant_column');
        });

        Schema::create('sales_funnel_stages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->integer('position')->default(0);
            $table->string('color')->default('#8B5CF6');
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });

        Schema::create('sales_opportunities', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('stage_id');
            $table->uuid('contact_id')->nullable();
            $table->uuid('assigned_to')->nullable();
            $table->text('title');
            $table->decimal('value', 15, 4)->default(0)->nullable();
            $table->integer('probability')->default(50)->nullable();
            $table->dateTime('expected_close_date', 6)->nullable();
            $table->string('status')->default('open');
            $table->text('notes')->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });

        Schema::create('products', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('description')->nullable();
            $table->string('sku')->nullable();
            $table->text('category')->nullable();
            $table->decimal('unit_price', 15, 4)->default(0)->nullable();
            $table->decimal('cost_price', 15, 4)->default(0)->nullable();
            $table->integer('stock_quantity')->default(0)->nullable();
            $table->text('image_url')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->string('barcode')->nullable();
            $table->string('gtin')->nullable();
            $table->string('internal_code')->nullable();
            $table->string('product_type')->default('product')->nullable();
            $table->boolean('is_favorite')->default(false)->nullable();
            $table->integer('stock_min')->default(0)->nullable();
            $table->text('stock_location')->nullable();
            $table->text('batch')->nullable();
            $table->date('expiry_date')->nullable();
            $table->string('ncm')->nullable();
            $table->string('cfop')->nullable();
            $table->text('cst')->nullable();
            $table->text('cest')->nullable();
            $table->text('origin')->default(DB::raw('(\'national\')'))->nullable();
            $table->decimal('margin', 15, 4)->default(0)->nullable();
            $table->index(['barcode'], 'idx_products_barcode');
            $table->index(['gtin'], 'idx_products_gtin');
            $table->index(['sku'], 'idx_products_sku');
            $table->index(['tenant_id', 'is_active'], 'idx_products_tenant_active');
        });

        Schema::create('stores', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->text('name');
            $table->text('address')->nullable();
            $table->string('phone')->nullable();
            $table->uuid('manager_id')->nullable();
            $table->boolean('is_active')->default(true)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->index(['tenant_id'], 'idx_stores_tenant');
        });

        Schema::create('store_users', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('store_id');
            $table->uuid('user_id');
            $table->string('role')->default('operator')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->unique(['store_id', 'user_id'], 'store_users_store_id_user_id_key');
        });

        Schema::create('store_inventory', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('store_id');
            $table->uuid('product_id');
            $table->integer('quantity')->default(0)->nullable();
            $table->integer('min_quantity')->default(0)->nullable();
            $table->text('location')->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['store_id', 'product_id'], 'store_inventory_store_id_product_id_key');
            $table->index(['store_id'], 'idx_store_inventory_store');
        });

        Schema::create('cash_registers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('store_id');
            $table->uuid('opened_by');
            $table->uuid('closed_by')->nullable();
            $table->dateTime('opened_at', 6)->useCurrent()->nullable();
            $table->dateTime('closed_at', 6)->nullable();
            $table->decimal('opening_balance', 15, 4)->default(0)->nullable();
            $table->decimal('closing_balance', 15, 4)->nullable();
            $table->decimal('expected_balance', 15, 4)->nullable();
            $table->decimal('difference', 15, 4)->nullable();
            $table->string('status')->default('open')->nullable();
            $table->text('notes')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->index(['store_id'], 'idx_cash_registers_store');
            $table->index(['status'], 'idx_cash_registers_status');
        });

        Schema::create('cash_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('cash_register_id');
            $table->string('type');
            $table->decimal('amount', 15, 4);
            $table->text('reason')->nullable();
            $table->uuid('created_by');
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->index(['cash_register_id'], 'idx_cash_movements_register');
        });

        Schema::create('service_orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('contact_id')->nullable();
            $table->uuid('ticket_id')->nullable();
            $table->uuid('assigned_to')->nullable();
            $table->text('title');
            $table->text('description')->nullable();
            $table->string('status')->default('open');
            $table->string('priority')->default('medium');
            $table->dateTime('due_date', 6)->nullable();
            $table->dateTime('completed_at', 6)->nullable();
            $table->decimal('total_value', 15, 4)->default(0)->nullable();
            $table->text('notes')->nullable();
            $table->json('metadata')->default(DB::raw('(\'{}\')'))->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->integer('order_number');
            $table->string('receipt_type')->default('none')->nullable();
            $table->json('fiscal_data')->default(DB::raw('(\'{}\')'))->nullable();
            $table->string('payment_method')->nullable();
            $table->json('payment_details')->default(DB::raw('(\'{}\')'))->nullable();
            $table->string('payment_status')->default('pending')->nullable();
            $table->integer('installments')->default(1)->nullable();
            $table->decimal('discount_value', 15, 4)->default(0)->nullable();
            $table->text('equipment')->nullable();
            $table->text('defect_reported')->nullable();
            $table->json('checklist')->default(DB::raw('(\'[]\')'))->nullable();
            $table->uuid('store_id')->nullable();
            $table->uuid('cash_register_id')->nullable();
            $table->index(['store_id'], 'idx_service_orders_store');
            $table->index(['cash_register_id'], 'idx_service_orders_register');
        });

        Schema::create('service_order_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('service_order_id');
            $table->text('description');
            $table->decimal('quantity', 15, 4)->default(1);
            $table->decimal('unit_price', 15, 4)->default(0);
            $table->decimal('total', 15, 4)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->uuid('product_id')->nullable();
            $table->text('image_url')->nullable();
        });

        Schema::create('pdv_permissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->uuid('tenant_id');
            $table->boolean('can_create_sale')->default(true)->nullable();
            $table->boolean('can_cancel_sale')->default(false)->nullable();
            $table->boolean('can_give_discount')->default(false)->nullable();
            $table->boolean('can_view_reports')->default(false)->nullable();
            $table->boolean('can_change_payment')->default(false)->nullable();
            $table->boolean('can_change_price')->default(false)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['user_id', 'tenant_id'], 'pdv_permissions_user_id_tenant_id_key');
        });

        Schema::create('fiscal_config', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->string('cnpj')->nullable();
            $table->text('inscricao_estadual')->nullable();
            $table->text('razao_social')->nullable();
            $table->text('nome_fantasia')->nullable();
            $table->json('endereco')->default(DB::raw('(\'{}\')'))->nullable();
            $table->string('csc_token')->nullable();
            $table->string('csc_id')->nullable();
            $table->string('nfe_provider')->default('none')->nullable();
            $table->string('nfe_api_key')->nullable();
            $table->text('ambiente')->default(DB::raw('(\'homologacao\')'))->nullable();
            $table->integer('serie_nfce')->default(1)->nullable();
            $table->integer('numero_nfce')->default(1)->nullable();
            $table->text('certificado_digital_url')->nullable();
            $table->boolean('is_active')->default(false)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
            $table->unique(['tenant_id'], 'fiscal_config_tenant_id_key');
        });

        Schema::create('accounts_receivable', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('contact_id')->nullable();
            $table->uuid('service_order_id')->nullable();
            $table->integer('installment_number')->default(1);
            $table->integer('total_installments')->default(1);
            $table->decimal('amount', 12, 2);
            $table->date('due_date');
            $table->string('status')->default('pending');
            $table->dateTime('paid_at', 6)->nullable();
            $table->string('payment_method')->nullable();
            $table->text('notes')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->nullable();
            $table->dateTime('updated_at', 6)->useCurrent()->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('accounts_receivable');
        Schema::dropIfExists('fiscal_config');
        Schema::dropIfExists('pdv_permissions');
        Schema::dropIfExists('service_order_items');
        Schema::dropIfExists('service_orders');
        Schema::dropIfExists('cash_movements');
        Schema::dropIfExists('cash_registers');
        Schema::dropIfExists('store_inventory');
        Schema::dropIfExists('store_users');
        Schema::dropIfExists('stores');
        Schema::dropIfExists('products');
        Schema::dropIfExists('sales_opportunities');
        Schema::dropIfExists('sales_funnel_stages');
        Schema::dropIfExists('crm_leads');
        Schema::dropIfExists('crm_columns');
    }
};
