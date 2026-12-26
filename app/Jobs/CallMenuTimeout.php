<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Services\Calls\CallMenus;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/** Fim do tempo de espera do menu de voz: sem atendente, a ligação termina com o indisponível. */
class CallMenuTimeout implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public function __construct(public readonly string $callId)
    {
        $this->afterCommit();
    }

    public function handle(CallMenus $menus): void
    {
        $menus->timeout($this->callId);
    }
}
