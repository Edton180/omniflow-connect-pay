<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Data\Store;
use App\Services\EvolutionGo\WebhookProcessor;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Processa um evento recebido da Evolution Go (mensagem, recibo, conexão, QR Code). */
class ProcessEvolutionGoWebhook implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public array $backoff = [5, 30, 120];

    public function __construct(public readonly string $channelId, public readonly array $payload, public readonly ?string $logId = null) {}

    public function handle(WebhookProcessor $processor): void
    {
        $channel = Store::system()->find('channels', $this->channelId);
        if (! $channel) {
            $this->log('ignored', 'Canal não existe mais');

            return;
        }
        $processor->process($channel, $this->payload);
        $this->log('processed');
    }

    public function failed(Throwable $e): void
    {
        $this->log('failed', $e->getMessage());
    }

    private function log(string $status, ?string $error = null): void
    {
        if (! $this->logId) {
            return;
        }
        DB::table('webhook_logs')->where('id', $this->logId)->update([
            'status' => $status,
            'error_message' => $error ? mb_substr($error, 0, 1000) : null,
            'processed_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            'retry_count' => max(0, $this->attempts() - 1),
        ]);
    }
}
