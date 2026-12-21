<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Perfis de acesso: a empresa cria perfis (ex.: "Vendas", "Financeiro") com as telas liberadas
 * e escolhe o perfil de cada atendente. Sem perfil, vale o que o plano da empresa libera.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('access_profiles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('tenant_id')->index();
            $table->string('name', 120);
            $table->json('modules')->nullable();
            $table->timestamp('created_at')->nullable()->useCurrent();
            $table->timestamp('updated_at')->nullable()->useCurrent();
        });
        Schema::table('profiles', function (Blueprint $table) {
            $table->uuid('access_profile_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('profiles', function (Blueprint $table) {
            $table->dropIndex(['access_profile_id']);
            $table->dropColumn('access_profile_id');
        });
        Schema::dropIfExists('access_profiles');
    }
};
