<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sequências (cadência): etapas enviadas uma após a outra, com intervalo, janela de horário e dias,
 * que param quando o contato responde.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sequences', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('channel_id')->nullable()->constrained('channels')->nullOnDelete();
            $table->string('name');
            $table->boolean('is_active')->default(true);
            $table->boolean('exit_on_reply')->default(true);
            $table->string('on_finish', 20)->default('finish');
            $table->string('window_start', 5)->default('08:00');
            $table->string('window_end', 5)->default('18:00');
            $table->json('days')->nullable();
            $table->timestamps();
        });
        Schema::create('sequence_steps', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('sequence_id')->constrained('sequences')->cascadeOnDelete();
            $table->integer('position')->default(0);
            $table->integer('delay_minutes')->default(0);
            $table->text('message')->nullable();
            $table->foreignUuid('flow_id')->nullable()->constrained('flows')->nullOnDelete();
            // WhatsApp oficial: modelo aprovado para quem está fora da janela de 24 h
            $table->string('template_name', 512)->nullable();
            $table->string('template_language', 20)->nullable();
            $table->json('template_params')->nullable();
            $table->integer('sent_count')->default(0);
            $table->timestamps();
            $table->index(['sequence_id', 'position']);
        });
        Schema::create('sequence_enrollments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('sequence_id')->constrained('sequences')->cascadeOnDelete();
            $table->foreignUuid('contact_id')->constrained('contacts')->cascadeOnDelete();
            $table->integer('step')->default(0);
            $table->dateTime('next_at')->nullable();
            $table->string('status', 20)->default('active');
            $table->string('last_error', 500)->nullable();
            $table->string('source', 20)->nullable();
            $table->timestamps();
            $table->unique(['sequence_id', 'contact_id']);
            $table->index(['status', 'next_at']);
            $table->index(['contact_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sequence_enrollments');
        Schema::dropIfExists('sequence_steps');
        Schema::dropIfExists('sequences');
    }
};
