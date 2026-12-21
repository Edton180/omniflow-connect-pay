<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Claude Sonnet e Opus 5.5 passam para a versão 5.6 no chatbot e nos agentes de IA (dez/2026). */
return new class extends Migration
{
    private const MAP = [
        'anthropic/claude-sonnet-5-5' => 'anthropic/claude-sonnet-5-6',
        'anthropic/claude-opus-5-5' => 'anthropic/claude-opus-5-6',
    ];

    public function up(): void
    {
        foreach (self::MAP as $old => $new) {
            foreach (['', 'ext:'] as $prefix) {
                DB::table('chatbot_settings')->where('default_model', $prefix.$old)->update(['default_model' => $prefix.$new]);
                if (Schema::hasTable('ai_agents')) {
                    DB::table('ai_agents')->where('model', $prefix.$old)->update(['model' => $prefix.$new]);
                }
            }
        }
    }

    public function down(): void {}
};
