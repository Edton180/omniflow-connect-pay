<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Segurança do Trabalho, fase 11: modalidade da turma (a NR-35 passou a exigir treinamento presencial). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sst_trainings', function (Blueprint $table) {
            $table->string('modality', 14)->default('presencial')->after('kind'); // presencial, semipresencial, ead
        });
    }

    public function down(): void
    {
        Schema::table('sst_trainings', function (Blueprint $table) {
            $table->dropColumn('modality');
        });
    }
};
