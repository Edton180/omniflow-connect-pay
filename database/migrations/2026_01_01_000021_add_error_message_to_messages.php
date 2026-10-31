<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Motivo da falha de envio, mostrado ao atendente na conversa. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('messages', 'error_message')) {
            Schema::table('messages', function (Blueprint $table) {
                $table->text('error_message')->nullable()->after('status');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('messages', 'error_message')) {
            Schema::table('messages', function (Blueprint $table) {
                $table->dropColumn('error_message');
            });
        }
    }
};
