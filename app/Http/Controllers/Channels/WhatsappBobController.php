<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Channels;

use App\Services\WhatsappBob\WhatsappBobService;

/** Prefixo: /api/channels/{canal}/whatsapp-bob (mesmas ações do canal Evolution Go). */
class WhatsappBobController extends EvolutionGoController
{
    public function __construct(WhatsappBobService $service)
    {
        parent::__construct($service);
    }
}
