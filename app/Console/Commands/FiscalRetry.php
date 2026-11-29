<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Pdv\FiscalService;
use Illuminate\Console\Command;

/**
 * Contingência da NFC-e: reenvia as notas que ficaram pendentes porque a SEFAZ (ou a
 * internet) estava fora do ar, e consulta as que ficaram em processamento. A venda nunca
 * trava por causa da nota. Ver docs/pdv/tef.md.
 */
class FiscalRetry extends Command
{
    protected $signature = 'fiscal:retry {--limite=50 : Quantas notas tentar nesta rodada} {--empresa= : Só esta empresa}';

    protected $description = 'Reenvia as NFC-e pendentes de comunicação com a SEFAZ';

    public function handle(FiscalService $fiscal): int
    {
        $r = $fiscal->retryPending((int) $this->option('limite'), $this->option('empresa') ?: null);
        $this->info("Notas tentadas: {$r['tentadas']} | autorizadas: {$r['autorizadas']} | ainda pendentes: {$r['pendentes']} | com erro: {$r['erros']}");

        return self::SUCCESS;
    }
}
