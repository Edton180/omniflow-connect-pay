<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 7: avaliação de riscos psicossociais (NR-1). Questionários anônimos
 * por link, QR Code, WhatsApp, e-mail, SMS ou papel; resultado por setor com semáforo e plano de ação no PGR.
 * As respostas não guardam quem respondeu nem a hora: só o setor e o dia.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_psy_surveys', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->string('title', 200);
            $table->string('instrument', 10)->default('custom'); // copsoq, hseit, custom
            $table->text('intro')->nullable();
            $table->json('questions')->nullable(); // [{id, dimension, text, reverse, weight}]
            $table->json('sector_ids')->nullable(); // vazio = todos os setores da empresa
            $table->unsignedSmallInteger('min_group')->default(5); // setor com menos respostas não aparece
            $table->string('status', 10)->default('draft'); // draft, open, closed
            $table->string('token', 32)->nullable()->unique();
            $table->date('closes_on')->nullable();
            $table->uuid('previous_id')->nullable(); // avaliação anterior, para comparar
            $table->unsignedInteger('response_count')->default(0);
            $table->unsignedInteger('invited_count')->default(0);
            $table->json('results')->nullable();
            $table->longText('ai_summary')->nullable();
            $table->timestamp('ai_at')->nullable();
            $table->timestamp('pgr_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_psy_responses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('survey_id')->index();
            $table->uuid('sector_id')->nullable();
            $table->string('channel', 10); // link, qr, whatsapp, email, sms, paper, sheet
            $table->json('answers'); // {pergunta: 1..5}
            $table->date('answered_on');
        });
        Schema::create('sst_psy_invites', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('survey_id')->index();
            $table->uuid('employee_id');
            $table->string('channel', 10); // whatsapp, email, sms
            $table->uuid('message_id')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->unique(['survey_id', 'employee_id', 'channel']);
        });
        Schema::table('sst_risks', function (Blueprint $table) {
            $table->uuid('psy_survey_id')->nullable()->index();
        });
        Schema::table('sst_actions', function (Blueprint $table) {
            $table->uuid('psy_survey_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('sst_actions', fn (Blueprint $t) => $t->dropColumn('psy_survey_id'));
        Schema::table('sst_risks', fn (Blueprint $t) => $t->dropColumn('psy_survey_id'));
        Schema::dropIfExists('sst_psy_invites');
        Schema::dropIfExists('sst_psy_responses');
        Schema::dropIfExists('sst_psy_surveys');
    }
};
