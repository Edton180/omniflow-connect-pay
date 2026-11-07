<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\WhatsappBob;

use App\Services\EvolutionGo\EvolutionGoService;

/**
 * Canal "whatsapp_bob": API WhatsApp BOB, baseada na Evolution Go. A API é a mesma da Evolution Go,
 * então todo o ciclo (QR Code, pareamento, envio, figurinhas, webhooks) é reaproveitado, só com outro
 * servidor (config/whatsapp-bob.php) e outro endereço de webhook.
 */
class WhatsappBobService extends EvolutionGoService
{
    public const TYPE = 'whatsapp_bob';

    public const CONFIG = 'whatsapp-bob';

    public const WEBHOOK_PATH = 'whatsapp-bob';

    public const LABEL = 'API WhatsApp BOB';

    public const ENV = 'WHATSAPP_BOB';
}
