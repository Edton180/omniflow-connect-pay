<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Disparos em massa pelo servidor: intervalo entre envios e último erro da campanha. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            if (! Schema::hasColumn('broadcast_campaigns', 'interval_seconds')) {
                $table->unsignedInteger('interval_seconds')->default(2)->after('status');
            }
            if (! Schema::hasColumn('broadcast_campaigns', 'last_error')) {
                $table->text('last_error')->nullable()->after('failed_count');
            }
        });
        Schema::table('broadcast_recipients', function (Blueprint $table) {
            $table->index(['campaign_id', 'status'], 'broadcast_recipients_campaign_status_idx');
        });
    }

    public function down(): void
    {
        Schema::table('broadcast_recipients', function (Blueprint $table) {
            $table->dropIndex('broadcast_recipients_campaign_status_idx');
        });
        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            $table->dropColumn(['interval_seconds', 'last_error']);
        });
    }
};
