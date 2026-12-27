<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Site (página inicial) 100% editável: lista de funções, perguntas frequentes, textos fixos e seções visíveis.
 * Vazio = o site usa o conteúdo padrão, que acompanha as funções do sistema.
 */
return new class extends Migration
{
    private const COLUMNS = ['modules', 'faq', 'texts', 'sections'];

    public function up(): void
    {
        Schema::table('landing_page_settings', function (Blueprint $table) {
            foreach (self::COLUMNS as $column) {
                if (! Schema::hasColumn('landing_page_settings', $column)) {
                    $table->json($column)->nullable();
                }
            }
        });
    }

    public function down(): void
    {
        Schema::table('landing_page_settings', function (Blueprint $table) {
            $table->dropColumn(self::COLUMNS);
        });
    }
};
