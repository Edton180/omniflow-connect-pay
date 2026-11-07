<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Services\WhatsappBob\WhatsappBobService;

/** POST /api/webhooks/whatsapp-bob/{canal}/{segredo} e /api/webhooks/whatsapp-bob (global). */
class WhatsappBobWebhookController extends EvolutionWebhookController
{
    protected function type(): string
    {
        return WhatsappBobService::TYPE;
    }
}
