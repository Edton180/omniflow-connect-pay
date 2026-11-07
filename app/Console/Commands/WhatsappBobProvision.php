<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\WhatsappBob\WhatsappBobProvisioner;

class WhatsappBobProvision extends EvolutionGoProvision
{
    protected $signature = 'whatsapp-bob:provision {--quiet-if-done : Não roda se o canal padrão já foi provisionado}';

    protected $description = 'Confere a API WhatsApp BOB e cria o canal/instância padrão com webhook (idempotente)';

    protected function provisioner(): EvolutionGoProvisioner
    {
        return app(WhatsappBobProvisioner::class);
    }
}
