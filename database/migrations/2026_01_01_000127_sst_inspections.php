<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 6c: checklists e inspeções pelo celular (com fotos e sem internet),
 * investigação de acidentes com ações no plano, e canal de denúncias anônimo (Lei 14.457/2022).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sst_checklists', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 160);
            $table->text('description')->nullable();
            $table->json('items')->nullable(); // [{id, section, text}]
            $table->boolean('active')->default(true);
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_inspections', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('checklist_id')->nullable();
            $table->string('title', 200);
            $table->string('place', 255)->nullable();
            $table->string('inspector_name', 160)->nullable();
            $table->timestamp('performed_at')->nullable();
            $table->string('status', 10)->default('draft'); // draft, done
            $table->json('answers')->nullable(); // [{id, section, text, answer: ok|nok|na, note, photos[], action}]
            $table->unsignedSmallInteger('ok_count')->nullable();
            $table->unsignedSmallInteger('nok_count')->nullable();
            $table->decimal('score', 5, 1)->nullable(); // % de itens conformes
            $table->text('notes')->nullable();
            $table->string('client_uid', 40)->nullable()->unique(); // feita sem internet: evita gravar duas vezes
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::table('sst_actions', function (Blueprint $table) {
            $table->uuid('inspection_id')->nullable()->index();
            $table->uuid('accident_id')->nullable()->index();
        });
        Schema::table('sst_accidents', function (Blueprint $table) {
            $table->json('investigation')->nullable(); // equipe, sequência, causas imediatas, porquês, causa raiz, conclusão
            $table->string('investigation_status', 10)->nullable(); // open, done
            $table->timestamp('investigated_at')->nullable();
        });
        Schema::table('sst_companies', function (Blueprint $table) {
            $table->string('report_key', 40)->nullable()->unique(); // link do canal de denúncias
        });
        Schema::create('sst_reports', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('company_id')->index();
            $table->string('protocol', 12)->unique();
            $table->string('secret_hash', 64); // senha de acompanhamento (sha-256); nada que identifique quem denunciou
            $table->string('category', 20);
            $table->longText('description');
            $table->string('place', 255)->nullable();
            $table->date('occurred_on')->nullable();
            $table->string('status', 14)->default('received'); // received, investigating, closed, dismissed
            $table->text('public_reply')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::create('sst_report_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->uuid('report_id')->index();
            $table->uuid('user_id')->nullable();
            $table->string('kind', 10); // received, viewed, status, reply, note
            $table->text('body')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sst_report_events');
        Schema::dropIfExists('sst_reports');
        Schema::table('sst_companies', fn (Blueprint $t) => $t->dropColumn('report_key'));
        Schema::table('sst_accidents', fn (Blueprint $t) => $t->dropColumn(['investigation', 'investigation_status', 'investigated_at']));
        Schema::table('sst_actions', fn (Blueprint $t) => $t->dropColumn(['inspection_id', 'accident_id']));
        Schema::dropIfExists('sst_inspections');
        Schema::dropIfExists('sst_checklists');
    }
};
