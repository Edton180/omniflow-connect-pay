<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 3b: agendamento de exames ocupacionais. Cada agendamento vira um
 * compromisso na Agenda e, se pedido, um lembrete no WhatsApp do funcionário na véspera.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_exam_schedules', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->string('kind', 12); // tipo do ASO: admissional, periodico, retorno, mudanca, demissional, monitoracao
            $table->timestamp('scheduled_at')->nullable();
            $table->unsignedSmallInteger('duration_minutes')->default(30);
            $table->string('place', 255)->nullable();
            $table->text('notes')->nullable();
            $table->string('status', 10)->default('scheduled'); // scheduled, done, missed, canceled
            $table->boolean('remind')->default(true);
            $table->uuid('contact_id')->nullable();
            $table->uuid('appointment_id')->nullable();
            $table->uuid('reminder_id')->nullable(); // scheduled_messages
            $table->string('reminder_note', 160)->nullable(); // por que o lembrete não foi agendado
            $table->uuid('aso_id')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_exam_schedules');
    }
};
