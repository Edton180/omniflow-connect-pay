<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * - tenants.reopen_grace_minutes: carência pós-atendimento. Se o cliente volta a escrever até N minutos
 *   depois do encerramento, o mesmo atendimento reabre com quem atendeu. Vazio = desligado.
 * - queues.business_hours: horário de atendimento da fila (mesmo formato do horário do canal).
 * - holidays: feriados da empresa (o atendimento automático responde como fora do horário).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->unsignedInteger('reopen_grace_minutes')->nullable();
        });
        Schema::table('queues', function (Blueprint $table) {
            $table->json('business_hours')->nullable();
        });
        Schema::create('holidays', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->date('date');
            $table->string('name', 120);
            $table->boolean('every_year')->default(false);
            $table->timestamp('created_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('holidays');
        Schema::table('queues', function (Blueprint $table) {
            $table->dropColumn('business_hours');
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn('reopen_grace_minutes');
        });
    }
};
