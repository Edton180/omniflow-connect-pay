<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\EvolutionGo\EvolutionGoService;
use App\Services\WhatsappBob\WhatsappBobService;

class WhatsappBobReconnect extends EvolutionGoReconnect
{
    protected $signature = 'whatsapp-bob:reconnect {instance? : Nome da instância (vazio = todas as desconectadas)} {--sync-webhooks : Também reaplica o webhook} {--sanitizar : Reinicia a conexão (sem novo QR) dos números conectados que estão sem eventos há horas}';

    protected $description = 'Reconecta instâncias travadas da API WhatsApp BOB e, se pedido, reaplica os webhooks';

    protected function service(): EvolutionGoService
    {
        return app(WhatsappBobService::class);
    }
}
