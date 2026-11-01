<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Data\Hooks;
use App\Data\Store;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\ChannelWebhooks;
use App\Services\Channels\ReceivesWebhooks;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

/**
 * Cadastra o webhook no provedor quando o canal é criado ou as credenciais mudam
 * (Telegram, Z-API, Evolution API, página do Facebook/Instagram). O resultado
 * fica em config.webhook_status para a tela mostrar.
 */
class RegisterChannelWebhook implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public const AUTO = ['telegram', 'zapi', 'evolution', 'facebook', 'instagram'];

    /** Campos que, quando mudam, pedem novo cadastro. */
    public const FIELDS = ['bot_token', 'token', 'access_token', 'page_access_token', 'instance_id', 'instance_name', 'server_url', 'api_key', 'client_token', 'page_id'];

    public int $tries = 2;

    public function __construct(public readonly string $channelId)
    {
        $this->afterCommit();
    }

    public static function enqueue(string $channelId): void
    {
        $job = new self($channelId);
        config('queue.default') === 'sync' && ! app()->runningInConsole() ? dispatch($job)->afterResponse() : dispatch($job);
    }

    public function handle(ChannelManager $channels): void
    {
        $db = Store::system();
        $channel = $db->find('channels', $this->channelId);
        if (! $channel || ! ChannelManager::supports($channel['type'])) {
            return;
        }
        $driver = $channels->driver($channel['type']);
        if (! $driver instanceof ReceivesWebhooks) {
            return;
        }
        try {
            // url() cria o segredo na primeira vez: relê o canal para o driver enviar o segredo junto
            $url = ChannelWebhooks::url($channel);
            $channel = $db->find('channels', $channel['id']) ?? $channel;
            $message = $driver->registerWebhook($channel, $url);
            $status = ['ok' => true, 'message' => $message, 'at' => now()->toIso8601String()];
        } catch (Throwable $e) {
            $status = ['ok' => false, 'message' => mb_substr($e->getMessage(), 0, 300), 'at' => now()->toIso8601String()];
        }
        Hooks::mute(fn () => $db->mergeJson('channels', $channel['id'], 'config', ['webhook_status' => $status]));
    }
}
