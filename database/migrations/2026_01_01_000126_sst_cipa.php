<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 6b: CIPA (mandato, candidaturas, eleição online com voto secreto,
 * apuração, membros e reuniões com ata), brigada de incêndio e ordens de serviço da NR-1 com ciência.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_cipa_terms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->string('title', 160);
            $table->date('starts_on')->nullable();
            $table->date('ends_on')->nullable();
            $table->unsignedSmallInteger('seats')->default(1); // titulares eleitos pelos empregados
            $table->unsignedSmallInteger('alternates')->default(1); // suplentes
            $table->string('status', 10)->default('planning'); // planning, election, active, closed
            $table->timestamp('election_starts_at')->nullable();
            $table->timestamp('election_ends_at')->nullable();
            $table->timestamp('tallied_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_cipa_candidates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('term_id')->index();
            $table->uuid('company_id');
            $table->uuid('employee_id');
            $table->unsignedSmallInteger('number')->nullable();
            $table->unsignedInteger('votes')->nullable(); // preenchido na apuração
            $table->string('result', 10)->nullable(); // elected, alternate
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['term_id', 'employee_id']);
        });

        // Quem pode votar (um link por funcionário). O voto fica em outra tabela, sem ligação com quem votou.
        Schema::create('sst_cipa_voters', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('term_id')->index();
            $table->uuid('employee_id');
            $table->string('token', 64)->unique(); // sha256 do link
            $table->timestamp('voted_at')->nullable();
            $table->uuid('message_id')->nullable(); // convite no WhatsApp
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->unique(['term_id', 'employee_id']);
        });

        // Voto secreto: sem eleitor e sem hora
        Schema::create('sst_cipa_ballots', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('term_id')->index();
            $table->uuid('candidate_id')->nullable(); // vazio: voto em branco
        });

        Schema::create('sst_cipa_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('term_id')->index();
            $table->uuid('company_id');
            $table->uuid('employee_id');
            $table->string('side', 10); // employer (indicado) ou employees (eleito)
            $table->string('role', 12)->default('titular'); // presidente, vice, secretario, titular, suplente
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['term_id', 'employee_id']);
        });

        Schema::create('sst_cipa_meetings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('term_id')->index();
            $table->uuid('company_id');
            $table->string('kind', 14)->default('ordinaria'); // ordinaria, extraordinaria
            $table->timestamp('scheduled_at');
            $table->string('place', 255)->nullable();
            $table->text('agenda')->nullable(); // pauta
            $table->text('minutes')->nullable(); // ata
            $table->string('status', 10)->default('planned'); // planned, done, canceled
            $table->uuid('appointment_id')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_brigade_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('employee_id');
            $table->string('role', 12)->default('brigadista'); // lider, brigadista, socorrista
            $table->string('shift', 40)->nullable();
            $table->boolean('active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
            $table->unique(['company_id', 'employee_id']);
        });

        // Ordem de serviço de segurança (NR-1, 1.4.1 c): por cargo, com a ciência de cada funcionário
        Schema::create('sst_work_orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('role_id')->nullable(); // vazio: todos os cargos
            $table->string('title', 160);
            $table->longText('content')->nullable();
            $table->string('status', 10)->default('draft'); // draft, issued, canceled
            $table->timestamp('issued_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });

        Schema::create('sst_work_order_signs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('order_id')->index();
            $table->uuid('company_id');
            $table->uuid('employee_id');
            $table->string('signature_url', 500)->nullable();
            $table->timestamp('signed_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->unique(['order_id', 'employee_id']);
        });
    }

    public function down(): void
    {
        foreach (['sst_work_order_signs', 'sst_work_orders', 'sst_brigade_members', 'sst_cipa_meetings', 'sst_cipa_members', 'sst_cipa_ballots', 'sst_cipa_voters', 'sst_cipa_candidates', 'sst_cipa_terms'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
