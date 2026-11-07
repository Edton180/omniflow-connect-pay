<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Channels\MetaCosts;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Busca na Meta o custo real do mês de cada número do WhatsApp oficial e confere os avisos. */
class WabaCostsSync extends Command
{
    protected $signature = 'waba:costs-sync {--canal= : ID de um canal só}';

    protected $description = 'Atualiza os custos do WhatsApp oficial (pricing_analytics da Meta) e envia os avisos de franquia e limite';

    public function handle(MetaCosts $costs): int
    {
        $q = DB::table('channels')->whereIn('type', MetaCosts::WABA_TYPES)->where('status', 'active');
        if ($this->option('canal')) {
            $q->where('id', (string) $this->option('canal'));
        }
        foreach ($q->pluck('id') as $id) {
            $channel = \App\Data\Store::system()->find('channels', (string) $id);
            if (! $channel) {
                continue;
            }
            try {
                $s = $costs->refresh($channel);
                $this->line("{$channel['name']}: {$s['spent']} {$s['currency']} no mês, {$s['service_used']}/{$s['free_service_limit']} respostas grátis usadas");
            } catch (Throwable $e) {
                // Sem o ID da conta (WABA) ou token sem permissão: segue com a estimativa local
                $costs->checkAlerts($channel);
                $this->warn("{$channel['name']}: {$e->getMessage()}");
            }
        }

        return self::SUCCESS;
    }
}
