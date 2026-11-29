<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Tef\TefManager;
use Illuminate\Console\Command;

/**
 * Resolve as transações de TEF que ficaram pendentes: consulta a adquirente e,
 * se ela não confirmou, manda o desfazimento. Nenhuma venda fica paga sem prova,
 * e nenhum cliente é cobrado por uma venda que não fechou. Ver docs/pdv/tef.md.
 */
class TefSweep extends Command
{
    protected $signature = 'tef:sweep {--minutos= : Idade mínima da transação pendente (padrão 10)}';

    protected $description = 'Consulta e desfaz as transações de TEF pendentes há mais tempo que o limite';

    public function handle(TefManager $tef): int
    {
        $minutes = (int) ($this->option('minutos') ?: TefManager::UNDO_AFTER_MINUTES);
        $done = $tef->sweep($minutes);
        $this->info("Transações pendentes resolvidas: {$done}");

        return self::SUCCESS;
    }
}
