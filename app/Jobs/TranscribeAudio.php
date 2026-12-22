<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Data\Store;
use App\Services\AI\Transcriber;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/** Transcrição automática dos áudios recebidos (Configurações da empresa). */
class TranscribeAudio implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 2;

    public int $timeout = 75;

    public int $backoff = 60;

    public function __construct(public readonly string $messageId)
    {
        $this->afterCommit();
    }

    public function handle(Transcriber $transcriber): void
    {
        $message = Store::system()->find('messages', $this->messageId);
        if (! $message || ! empty($message['payload']['transcription'])) {
            return;
        }
        try {
            $transcriber->transcribe($message);
        } catch (RuntimeException $e) {
            if ($e->getCode() === Transcriber::TEMPORARY && $this->attempts() < $this->tries) {
                throw $e; // a fila tenta de novo depois do backoff
            }
            Log::info('Áudio não transcrito', ['message_id' => $this->messageId, 'error' => $e->getMessage()]);
        }
    }
}
