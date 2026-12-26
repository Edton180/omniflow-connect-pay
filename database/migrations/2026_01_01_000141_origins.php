<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Origem dos anúncios (fase 9a): de qual anúncio ou campanha veio o atendimento, o contato e o
 * card do CRM (plataforma, campanha, conjunto, anúncio, UTM). Os atendimentos que já vieram de
 * anúncio (ad_referral) ganham a origem agora.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['tickets', 'contacts', 'crm_leads'] as $table) {
            Schema::table($table, function (Blueprint $t) {
                $t->json('origin')->nullable();
            });
        }

        DB::table('tickets')->whereNotNull('ad_referral')->orderBy('created_at')->select(['id', 'contact_id', 'ad_referral', 'created_at'])
            ->chunk(500, function ($rows) {
                foreach ($rows as $r) {
                    $ref = json_decode((string) $r->ad_referral, true);
                    $origin = is_array($ref) ? \App\Services\Marketing\Origins::fromReferral($ref) : null;
                    if ($origin) {
                        $origin['at'] = \Illuminate\Support\Carbon::parse($r->created_at)->toIso8601String();
                        DB::table('tickets')->where('id', $r->id)->update(['origin' => json_encode($origin)]);
                        if ($r->contact_id) {
                            DB::table('contacts')->where('id', $r->contact_id)->whereNull('origin')->update(['origin' => json_encode($origin)]);
                        }
                    }
                }
            });
    }

    public function down(): void
    {
        foreach (['tickets', 'contacts', 'crm_leads'] as $table) {
            Schema::table($table, function (Blueprint $t) {
                $t->dropColumn('origin');
            });
        }
    }
};
