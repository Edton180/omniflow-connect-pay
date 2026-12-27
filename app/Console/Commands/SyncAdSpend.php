<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Marketing\AdAccounts;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Traz o investimento dos anúncios (Meta Ads e Google Ads) de todas as contas conectadas. */
class SyncAdSpend extends Command
{
    protected $signature = 'ads:sync';

    protected $description = 'Atualiza o investimento das contas de anúncio conectadas';

    public function handle(AdAccounts $accounts): int
    {
        $ok = $fail = 0;
        foreach (DB::table('ad_accounts')->orderBy('synced_at')->cursor() as $acc) {
            $accounts->sync($acc) ? $ok++ : $fail++;
        }
        if ($ok + $fail > 0) {
            $this->info("{$ok} conta(s) atualizada(s), {$fail} com erro.");
        }

        return self::SUCCESS;
    }
}
