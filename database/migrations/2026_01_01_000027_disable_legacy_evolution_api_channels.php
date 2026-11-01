<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** A Evolution API antiga saiu do sistema (o WhatsApp não oficial é só pela Evolution Go). */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('channels')->where('type', 'evolution')->update(['status' => 'inactive', 'updated_at' => now()->utc()]);
    }

    public function down(): void {}
};
