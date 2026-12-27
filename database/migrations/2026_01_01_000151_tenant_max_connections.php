<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Limite de canais (conexões) individual por empresa. Vazio = vale o do plano (num_connections).
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('tenants', 'max_connections')) {
            Schema::table('tenants', function (Blueprint $table) {
                $table->unsignedInteger('max_connections')->nullable()->after('max_tickets');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('tenants', 'max_connections')) {
            Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn('max_connections'));
        }
    }
};
