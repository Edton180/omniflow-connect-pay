<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 6a: cursos (treinamentos das NRs) exigidos por cargo, turmas e eventos
 * de SST com vagas, lista de presença, certificado com código de validação e controle financeiro.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_courses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 160);
            $table->string('nr', 20)->nullable(); // norma (ex.: NR-35)
            $table->decimal('hours', 6, 2)->nullable();
            $table->unsignedSmallInteger('validity_months')->nullable(); // reciclagem
            $table->text('content')->nullable(); // conteúdo programático (vai no certificado)
            $table->boolean('active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        // Curso exigido para um cargo de uma empresa (sem cargo: todos os funcionários dela)
        Schema::create('sst_course_requirements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('course_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('role_id')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
        });

        Schema::create('sst_trainings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('kind', 10)->default('training'); // training (turma de curso) ou event (palestra, SIPAT, simulado)
            $table->uuid('course_id')->nullable()->index();
            $table->uuid('company_id')->nullable()->index(); // vazio: turma aberta a várias empresas
            $table->string('title', 160)->nullable(); // nome do evento (a turma usa o do curso)
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->string('place', 255)->nullable();
            $table->uuid('instructor_id')->nullable(); // sst_professionals
            $table->string('instructor_name', 160)->nullable();
            $table->unsignedInteger('seats')->nullable();
            $table->decimal('price', 12, 2)->nullable(); // por participante
            $table->decimal('cost', 12, 2)->nullable(); // custo da turma (instrutor, sala, material)
            $table->string('status', 10)->default('planned'); // planned, done, canceled
            $table->boolean('remind')->default(true); // lembrete no WhatsApp na véspera
            $table->uuid('appointment_id')->nullable();
            $table->boolean('billed')->default(false); // marcado: o servidor lança as cobranças por empresa
            $table->timestamp('billed_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_training_participants', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('training_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('company_id')->index();
            $table->string('status', 10)->default('enrolled'); // enrolled, present, absent
            $table->decimal('score', 5, 2)->nullable();
            $table->boolean('passed')->default(false);
            $table->string('signature_url', 500)->nullable(); // lista de presença assinada na tela
            $table->timestamp('signed_at')->nullable();
            $table->string('cert_code', 12)->nullable()->unique();
            $table->timestamp('cert_issued_at')->nullable();
            $table->date('valid_until')->nullable();
            $table->uuid('reminder_id')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['training_id', 'employee_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_training_participants');
        Schema::dropIfExists('sst_trainings');
        Schema::dropIfExists('sst_course_requirements');
        Schema::dropIfExists('sst_courses');
    }
};
