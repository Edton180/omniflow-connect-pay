<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho: prontuário eletrônico e sala de atendimento da clínica. Fichas clínicas
 * montadas pela clínica (anamnese, exame físico), atendimentos do dia com fila e chamada, sinais vitais
 * e respostas da ficha, e as medidas dos exames (audiometria, acuidade visual, espirometria).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_clinical_forms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 160);
            $table->json('fields')->nullable(); // [{key, label, type, options, section}]
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_consultations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id')->index();
            $table->uuid('schedule_id')->nullable()->index(); // sst_exam_schedules
            $table->string('kind', 12); // tipo do ASO
            $table->date('day')->index();
            $table->unsignedSmallInteger('queue_number')->nullable();
            $table->string('status', 12)->default('waiting'); // waiting, called, in_progress, done, missed
            $table->string('room', 60)->nullable();
            $table->timestamp('arrived_at')->nullable();
            $table->timestamp('called_at')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->uuid('doctor_id')->nullable(); // sst_professionals
            $table->uuid('form_id')->nullable(); // sst_clinical_forms
            $table->json('answers')->nullable();
            $table->json('vitals')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('aso_id')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->index(['tenant_id', 'day']);
        });

        Schema::table('sst_employee_exams', function (Blueprint $table) {
            $table->json('measurements')->nullable(); // {type: audiometria|acuidade|espirometria, ...}
        });
    }

    public function down(): void
    {
        Schema::table('sst_employee_exams', function (Blueprint $table) {
            $table->dropColumn('measurements');
        });
        Schema::dropIfExists('sst_consultations');
        Schema::dropIfExists('sst_clinical_forms');
    }
};
