<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Contas de anúncio (fase 9b): Meta Ads e Google Ads conectados pela empresa, e o investimento
 * diário por anúncio trazido de cada uma, para o relatório de anúncios mostrar custo por
 * atendimento, custo por card e retorno (ROAS).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ad_accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('platform', 10); // meta | google
            $table->string('name', 120);
            $table->string('external_id', 40); // act_123 (Meta) ou 1234567890 (Google)
            $table->string('currency', 3)->nullable();
            $table->text('credentials'); // criptografado: tokens nunca voltam para a tela
            $table->string('status', 12)->default('active'); // active | error
            $table->text('last_error')->nullable();
            $table->timestamp('synced_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'platform', 'external_id']);
            $table->foreign('tenant_id')->references('id')->on('tenants')->cascadeOnDelete();
        });
        Schema::create('ad_spend', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id');
            $table->uuid('account_id');
            $table->string('platform', 10);
            $table->date('date');
            $table->string('campaign_id', 40)->nullable();
            $table->string('campaign', 190)->nullable();
            $table->string('adset_id', 40)->nullable();
            $table->string('adset', 190)->nullable();
            $table->string('ad_id', 40);
            $table->string('ad', 190)->nullable();
            $table->decimal('spend', 14, 2)->default(0);
            $table->unsignedInteger('impressions')->default(0);
            $table->unsignedInteger('clicks')->default(0);
            $table->unique(['account_id', 'date', 'ad_id']);
            $table->index(['tenant_id', 'date']);
            $table->index(['tenant_id', 'ad_id']);
            $table->foreign('account_id')->references('id')->on('ad_accounts')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_spend');
        Schema::dropIfExists('ad_accounts');
    }
};
