<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Segurança do Trabalho, fase 4a: laudos (LTCAT, insalubridade e periculosidade, ergonomia,
 * proteção respiratória e auditiva) no mesmo cadastro dos programas, com a conclusão de cada
 * risco e um código de autenticidade gerado na emissão.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sst_risks', function (Blueprint $table) {
            $table->string('insalubrity', 8)->nullable(); // minimo, medio, maximo (NR-15); vazio: não insalubre
            $table->string('insalubrity_annex', 20)->nullable(); // anexo da NR-15
            $table->string('danger_annex', 20)->nullable(); // anexo da NR-16; vazio: não perigoso
        });
        Schema::table('sst_programs', function (Blueprint $table) {
            $table->string('auth_code', 12)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('sst_risks', fn (Blueprint $table) => $table->dropColumn(['insalubrity', 'insalubrity_annex', 'danger_annex']));
        Schema::table('sst_programs', fn (Blueprint $table) => $table->dropColumn('auth_code'));
    }
};
