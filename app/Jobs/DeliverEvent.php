<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Services\Events\EventBus;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/** Envia um evento do sistema para o n8n e os webhooks de saída da empresa. */
class DeliverEvent implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public int $timeout = 60;

    public function __construct(public readonly string $tenantId, public readonly string $event, public readonly array $data)
    {
        $this->afterCommit();
    }

    public function handle(EventBus $bus): void
    {
        $bus->deliver($this->tenantId, $this->event, $this->data);
    }
}
