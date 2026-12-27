<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Extras (fase 10b): sugestões de melhoria enviadas pelas empresas e avisos da página pública de status.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('suggestions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->nullable()->index();
            $table->uuid('user_id')->nullable();
            $table->string('category', 12)->default('melhoria'); // melhoria | problema | elogio
            $table->text('message');
            $table->string('page', 200)->nullable();
            $table->string('status', 12)->default('nova'); // nova | analise | planejada | feita | recusada
            $table->text('reply')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });
        Schema::create('status_incidents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('module', 20); // painel | whatsapp | disparos | ia | pagamentos | api
            $table->string('severity', 12)->default('minor'); // minor | major | maintenance
            $table->string('title', 120);
            $table->text('message')->nullable();
            $table->timestamp('started_at');
            $table->timestamp('resolved_at')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->index(['resolved_at', 'started_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('status_incidents');
        Schema::dropIfExists('suggestions');
    }
};
