<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 2a: matriz de risco configurável, inventário de riscos por
 * setor/GHE/cargo (avaliação qualitativa ou quantitativa) e plano de ação ligado às Tarefas.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_risk_matrices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 120);
            $table->json('probability_labels'); // linhas, da menor para a maior (2 a 10)
            $table->json('severity_labels');    // colunas, da menor para a maior (2 a 10)
            $table->string('formula', 10)->default('multiply'); // multiply (P × S) ou sum (P + S)
            $table->json('bands');              // [{max, label, color}] em ordem crescente de nota
            $table->boolean('is_default')->default(false);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::table('sst_companies', function (Blueprint $table) {
            $table->uuid('risk_matrix_id')->nullable();
        });

        Schema::create('sst_risks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('sector_id')->nullable();
            $table->uuid('ghe_id')->nullable();
            $table->uuid('role_id')->nullable();
            $table->string('hazard_type', 12); // fisico, quimico, biologico, ergonomico, acidente, psicossocial
            $table->string('hazard', 200);     // agente ou perigo
            $table->string('esocial_code', 12)->nullable(); // código da tabela 24 do eSocial
            $table->string('source', 200)->nullable();      // fonte geradora / atividade
            $table->text('damage')->nullable();             // possíveis lesões ou agravos
            $table->string('exposure', 12)->nullable();     // habitual, intermitente, eventual
            $table->string('assessment', 12)->default('qualitativa'); // qualitativa ou quantitativa
            $table->string('technique', 160)->nullable();
            $table->string('instrument', 160)->nullable();
            $table->decimal('measured_value', 12, 4)->nullable();
            $table->decimal('limit_value', 12, 4)->nullable();
            $table->string('unit', 20)->nullable();
            $table->string('exposure_time', 60)->nullable();
            $table->boolean('special_activity')->default(false); // enseja aposentadoria especial
            $table->uuid('matrix_id')->nullable();
            $table->unsignedTinyInteger('probability')->nullable();
            $table->unsignedTinyInteger('severity')->nullable();
            $table->unsignedSmallInteger('score')->nullable();   // calculado pelo servidor
            $table->string('level', 40)->nullable();             // faixa da matriz, calculada
            $table->string('level_color', 9)->nullable();
            $table->text('controls')->nullable();  // medidas de controle existentes
            $table->text('epc')->nullable();
            $table->text('epi')->nullable();
            $table->date('assessed_at')->nullable();
            $table->uuid('assessor_id')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_actions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('risk_id')->nullable()->index();
            $table->string('title', 200);
            $table->text('description')->nullable();
            $table->string('control', 14)->nullable(); // eliminacao, substituicao, engenharia, administrativa, epi
            $table->string('responsible', 160)->nullable();
            $table->date('due_date')->nullable();
            $table->string('status', 10)->default('pending'); // pending, doing, done, canceled
            $table->uuid('task_id')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_actions');
        Schema::dropIfExists('sst_risks');
        Schema::table('sst_companies', fn (Blueprint $table) => $table->dropColumn('risk_matrix_id'));
        Schema::dropIfExists('sst_risk_matrices');
    }
};
