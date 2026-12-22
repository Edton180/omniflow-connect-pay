<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * CRM com vários painéis (vendas ou gestão), ganho e perda com motivo, perda automática por
 * inatividade e lixeira de 30 dias para painéis e cards.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_pipelines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('kind', 20)->default('sales'); // sales | management
            $table->integer('position')->default(0);
            $table->integer('auto_lose_days')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'deleted_at']);
        });
        Schema::create('crm_loss_reasons', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('name', 120);
            $table->integer('position')->default(0);
            $table->timestamps();
        });

        // Etapas passam a ter dono (o painel); a posição deixa de ser única por empresa
        Schema::table('crm_columns', function (Blueprint $table) {
            $table->index('tenant_id'); // a chave estrangeira da empresa usava o índice único
            $table->dropUnique('crm_columns_tenant_id_position_key');
            $table->foreignUuid('pipeline_id')->nullable()->after('tenant_id')->constrained('crm_pipelines')->cascadeOnDelete();
            $table->index(['pipeline_id', 'position']);
        });
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->string('status', 10)->default('open'); // open | won | lost
            $table->timestamp('closed_at')->nullable();
            $table->foreignUuid('lost_reason_id')->nullable()->constrained('crm_loss_reasons')->nullOnDelete();
            $table->string('lost_note', 500)->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->index(['tenant_id', 'status', 'deleted_at']);
        });

        // Quem já usa o CRM ganha um painel "Funil de vendas" com as etapas atuais
        $now = now();
        foreach (DB::table('crm_columns')->distinct()->pluck('tenant_id') as $tenant) {
            $id = (string) Str::uuid();
            DB::table('crm_pipelines')->insert(['id' => $id, 'tenant_id' => $tenant, 'name' => 'Funil de vendas', 'kind' => 'sales', 'position' => 0, 'created_at' => $now, 'updated_at' => $now]);
            DB::table('crm_columns')->where('tenant_id', $tenant)->update(['pipeline_id' => $id]);
        }
    }

    public function down(): void
    {
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->dropIndex(['tenant_id', 'status', 'deleted_at']);
            $table->dropConstrainedForeignId('lost_reason_id');
            $table->dropColumn(['status', 'closed_at', 'lost_note', 'deleted_at']);
        });
        Schema::table('crm_columns', function (Blueprint $table) {
            $table->dropIndex(['pipeline_id', 'position']);
            $table->dropConstrainedForeignId('pipeline_id');
        });
        Schema::dropIfExists('crm_loss_reasons');
        Schema::dropIfExists('crm_pipelines');
    }
};
