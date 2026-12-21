<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * - close_reasons: motivos de encerramento cadastrados pela empresa (aparecem no Resolver).
 * - tenants.require_close_reason: exige escolher ou escrever um motivo para resolver.
 * - tickets.paused_at: atendimento pausado (não conta para transbordo nem encerramento automático);
 *   volta sozinho quando o cliente responde.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('close_reasons', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 120);
            $table->string('color', 20)->nullable();
            $table->integer('position')->default(0);
            $table->timestamp('created_at')->nullable()->useCurrent();
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('require_close_reason')->default(false);
        });
        Schema::table('tickets', function (Blueprint $table) {
            $table->timestamp('paused_at', 6)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropColumn('paused_at');
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn('require_close_reason');
        });
        Schema::dropIfExists('close_reasons');
    }
};
