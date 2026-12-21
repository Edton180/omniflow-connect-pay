<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * - contacts.owner_id: carteira do atendente. Atendimento novo do contato vai primeiro para o dono,
 *   se ele estiver online na fila.
 * - tenants.hide_contact_data: atendentes veem telefone e e-mail do cliente mascarados (LGPD).
 * - profiles.birth_date: aniversário da equipe (aviso no sino no dia).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            $table->uuid('owner_id')->nullable()->index();
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('hide_contact_data')->default(false);
        });
        Schema::table('profiles', function (Blueprint $table) {
            $table->date('birth_date')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('profiles', function (Blueprint $table) {
            $table->dropColumn('birth_date');
        });
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn('hide_contact_data');
        });
        Schema::table('contacts', function (Blueprint $table) {
            $table->dropIndex(['owner_id']);
            $table->dropColumn('owner_id');
        });
    }
};
