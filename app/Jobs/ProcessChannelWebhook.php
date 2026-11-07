<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Data\Store;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\InboundMessageService;
use App\Services\Channels\ReceivesWebhooks;
use App\Services\Channels\WebhookResult;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Http\Request;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\InputBag;
use Throwable;

/**
 * Processa em fila o que um canal enviou ao webhook (mensagens novas e status).
 * Guarda a requisição como dados (corpo, campos, cabeçalhos) e a remonta aqui.
 */
class ProcessChannelWebhook implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public array $backoff = [5, 30, 120];

    public int $timeout = 180;

    public function __construct(
        public readonly string $channelId,
        public readonly array $request,
        public readonly ?string $logId = null,
    ) {}

    public static function capture(Request $request): array
    {
        return [
            'uri' => $request->fullUrl(),
            'params' => $request->request->all(),
            'query' => $request->query->all(),
            'content' => $request->getContent(),
            'content_type' => (string) $request->header('Content-Type', ''),
        ];
    }

    public function handle(ChannelManager $channels, InboundMessageService $inbound): void
    {
        $channel = Store::system()->find('channels', $this->channelId);
        if (! $channel || ! ChannelManager::supports($channel['type'])) {
            $this->log('ignored', 'Canal não existe mais');

            return;
        }
        $driver = $channels->driver($channel['type']);
        if (! $driver instanceof ReceivesWebhooks) {
            $this->log('ignored', 'Canal sem webhook');

            return;
        }
        $request = Request::create($this->request['uri'], 'POST', $this->request['params'], [], [], [
            'CONTENT_TYPE' => $this->request['content_type'],
        ], $this->request['content']);
        $request->query->replace($this->request['query']);
        if (str_contains($this->request['content_type'], 'json')) {
            $request->setJson(new InputBag((array) json_decode($this->request['content'], true)));
        }

        self::apply($channel, $driver->parseWebhook($request, $channel), $inbound);
        $this->log('processed');
    }

    /** Grava as mensagens e os status do resultado. */
    public static function apply(array $channel, WebhookResult $result, InboundMessageService $inbound): void
    {
        foreach ($result->messages as $message) {
            $inbound->handle($message);
        }
        if ($result->statuses) {
            $inbound->applyStatuses($channel, $result->statuses, $result->errors);
        }
        if ($result->pricing) {
            $inbound->applyPricing($result->pricing, $channel);
        }
        $inbound->applyReactions($result->reactions);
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
