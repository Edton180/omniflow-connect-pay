<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Provedor de IA antigo (gateway da plataforma anterior) passa a ser OpenAI. */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('chatbot_settings')->where('ai_provider', 'lovable')->update(['ai_provider' => 'openai']);
    }

    public function down(): void {}
};
