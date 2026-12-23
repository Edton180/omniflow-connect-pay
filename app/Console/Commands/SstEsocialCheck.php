<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Sst\SstEsocial;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Consulta no eSocial os lotes de SST enviados que ainda aguardam o retorno e grava o recibo. */
class SstEsocialCheck extends Command
{
    protected $signature = 'sst:esocial-check';

    protected $description = 'Consulta o retorno dos lotes de SST enviados ao eSocial';

    public function handle(): int
    {
        $tenants = DB::table('sst_esocial_events')->where('status', 'sent')->where('sent_at', '<=', now()->utc()->subMinutes(2))->distinct()->pluck('tenant_id');
        foreach ($tenants as $tenantId) {
            try {
                $r = SstEsocial::check((string) $tenantId);
                $this->line($tenantId.': '.json_encode($r));
            } catch (\Throwable $e) {
                $this->warn($tenantId.': '.$e->getMessage());
            }
        }

        return self::SUCCESS;
    }
}
