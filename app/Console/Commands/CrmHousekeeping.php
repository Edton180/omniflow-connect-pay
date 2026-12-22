<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Crm\CrmRules;
use Illuminate\Console\Command;

class CrmHousekeeping extends Command
{
    protected $signature = 'crm:housekeeping';

    protected $description = 'CRM: perda automática por inatividade e limpeza da lixeira (30 dias)';

    public function handle(): int
    {
        $r = CrmRules::housekeeping();
        $this->info("Cards perdidos por inatividade: {$r['lost']}. Removidos da lixeira: {$r['purged']}.");

        return self::SUCCESS;
    }
}
