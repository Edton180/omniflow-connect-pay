<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Campanhas que adicionam contatos a um grupo ou comunidade do WhatsApp (kind = group_add),
 * na mesma fila dos disparos em massa (kind = message).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            if (! Schema::hasColumn('broadcast_campaigns', 'kind')) {
                $table->string('kind', 20)->default('message')->after('channel_id');
            }
            if (! Schema::hasColumn('broadcast_campaigns', 'target_group_id')) {
                $table->string('target_group_id', 120)->nullable()->after('kind');
            }
            if (! Schema::hasColumn('broadcast_campaigns', 'target_group_name')) {
                $table->string('target_group_name', 255)->nullable()->after('target_group_id');
            }
            if (! Schema::hasColumn('broadcast_campaigns', 'invite_fallback')) {
                $table->boolean('invite_fallback')->default(false)->after('target_group_name');
            }
        });
    }

    public function down(): void
    {
        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            $table->dropColumn(['kind', 'target_group_id', 'target_group_name', 'invite_fallback']);
        });
    }
};
