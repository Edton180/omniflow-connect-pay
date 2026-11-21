<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\Privacy\PrivacyService;
use Illuminate\Console\Command;

/**
 * Anonimiza contatos sem atendimento há mais tempo que o prazo da empresa
 * (Privacidade › Guardar dados por). Roda todo dia junto com a limpeza por retenção.
 */
class PrivacyAnonymize extends Command
{
    protected $signature = 'privacy:anonymize-inactive';

    protected $description = 'Anonimiza contatos parados há mais tempo que o prazo de cada empresa (LGPD/GDPR)';

    public function handle(PrivacyService $privacy): int
    {
        $out = $privacy->anonymizeInactive(fn (string $line) => $this->line($line));
        $this->info("Concluído: {$out['contatos']} contatos anonimizados em {$out['empresas']} empresas com prazo configurado.");

        return self::SUCCESS;
    }
}
