<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Services\AI\Transcriber;
use App\Services\Calls\CallService;
use App\Services\EvolutionGo\EvolutionGoException;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/** Baixa a gravação de uma ligação feita pela API WhatsApp BOB e transcreve (se ligado no canal). */
class FetchCallRecording implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $timeout = 85;

    public int $backoff = 60;

    public function __construct(public readonly string $callId)
    {
        $this->afterCommit();
    }

    public function handle(CallService $calls): void
    {
        try {
            $calls->fetchBobRecording($this->callId);
        } catch (EvolutionGoException $e) {
            // BOB fora do ar: tenta de novo; a gravação continua guardada lá até ser baixada
            if ($this->attempts() < $this->tries) {
                throw $e;
            }
            Log::warning('Gravação da ligação não baixada', ['call' => $this->callId, 'error' => $e->getMessage()]);
        } catch (RuntimeException $e) {
            if ($e->getCode() === Transcriber::TEMPORARY && $this->attempts() < $this->tries) {
                throw $e;
            }
            Log::info('Ligação não transcrita', ['call' => $this->callId, 'error' => $e->getMessage()]);
        }
    }
}
