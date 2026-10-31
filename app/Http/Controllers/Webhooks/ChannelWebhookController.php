<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Data\Schema;
use App\Data\Store;
use App\Http\Controllers\Controller;
use App\Jobs\ProcessChannelWebhook;
use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\InboundMessageService;
use App\Services\Channels\ReceivesWebhooks;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Webhook de todos os canais: GET|POST /api/webhooks/canais/{canal}/{segredo}.
 *
 * O segredo (gerado por canal) identifica e protege o endereço; quando o
 * provedor assina as chamadas (Meta, Twilio, Telegram), a assinatura também é
 * conferida. Responde na hora e processa em fila.
 */
class ChannelWebhookController extends Controller
{
    public function __invoke(Request $request, ChannelManager $channels, string $channelId, string $secret): Response
    {
        $channel = Store::system()->find('channels', $channelId);
        $creds = $channel ? ChannelCredentials::get($channel) : [];
        if (! $channel || empty($creds['webhook_secret']) || ! hash_equals($creds['webhook_secret'], $secret)) {
            return response()->json(['error' => 'not found'], 404);
        }
        if (! ChannelManager::supports($channel['type'])) {
            return response()->json(['error' => 'canal sem webhook'], 404);
        }
        $driver = $channels->driver($channel['type']);
        if (! $driver instanceof ReceivesWebhooks) {
            return response()->json(['error' => 'canal sem webhook'], 404);
        }

        if ($request->isMethod('GET')) {
            return $driver->verifyWebhook($request, $channel) ?? response()->json(['ok' => true, 'channel' => $channel['type']]);
        }
        if (! $driver->authenticate($request, $channel)) {
            return response()->json(['error' => 'assinatura inválida'], 401);
        }

        $logId = Schema::newId();
        DB::table('webhook_logs')->insert([
            'id' => $logId,
            'gateway' => mb_substr((string) $channel['type'], 0, 50),
            'event_type' => mb_substr((string) ($request->input('event') ?? $request->input('type') ?? $request->input('object') ?? $request->input('MessageStatus') ?? 'message'), 0, 100),
            'event_id' => $channel['id'],
            'payload' => self::payload($request),
            'status' => 'received',
            'retry_count' => 0,
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        // Com anexos (e-mail de entrada) processa já: arquivos não vão para a fila
        if ($request->allFiles()) {
            $result = $driver->parseWebhook($request, $channel);
            ProcessChannelWebhook::apply($channel, $result, app(InboundMessageService::class));
            DB::table('webhook_logs')->where('id', $logId)->update(['status' => 'processed', 'processed_at' => now()->utc()->format('Y-m-d H:i:s.u')]);

            return $result->response ?? response()->json(['ok' => true]);
        }

        $job = new ProcessChannelWebhook($channel['id'], ProcessChannelWebhook::capture($request), $logId);
        if (config('queue.default') === 'sync') {
            dispatch($job)->afterResponse();
        } else {
            dispatch($job->onQueue(config('evolution-go.queue')));
        }

        // Twilio espera TwiML; os demais aceitam JSON
        if (in_array($channel['type'], ['twilio', 'twilio_sms'], true)) {
            return response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', 200, ['Content-Type' => 'text/xml']);
        }

        return response()->json(['ok' => true]);
    }

    /** Corpo para o registro (JSON válido; grande demais vira só o tamanho). */
    private static function payload(Request $request): string
    {
        $json = json_encode($request->except(['password']), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE) ?: '{}';

        return strlen($json) > 60000 ? json_encode(['truncated' => true, 'bytes' => strlen($json)]) : $json;
    }
}
