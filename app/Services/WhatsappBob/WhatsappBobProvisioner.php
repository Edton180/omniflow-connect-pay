<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\WhatsappBob;

use App\Services\EvolutionGo\EvolutionGoProvisioner;

/** Cria a instância e o canal padrão da API WhatsApp BOB (whatsapp-bob:provision). */
class WhatsappBobProvisioner extends EvolutionGoProvisioner
{
    public const SETTING_KEY = 'whatsapp_bob';

    public function __construct(WhatsappBobService $service)
    {
        parent::__construct($service);
    }
}
