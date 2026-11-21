<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Data\Schema;
use App\Data\Store;
use App\Http\Controllers\Controller;
use App\Jobs\ProcessEvolutionGoWebhook;
use App\Services\Channels\ChannelCredentials;
use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Recebe os eventos da Evolution Go.
 *
 *  POST /api/webhooks/evolution-go/{canal}/{segredo}  (webhook por instância,
 *       registrado sozinho pelo OmniFlow ao conectar o canal)
 *  POST /api/webhooks/evolution-go                    (WEBHOOK_URL global da
 *       Evolution Go; o canal é achado pelo instanceId + instanceToken)
 *
 * Responde 200 na hora e processa em fila, para a Evolution Go não reenviar.
 */
class EvolutionWebhookController extends Controller
{
    /** Tipo do canal e nome no log (a API WhatsApp BOB usa whatsapp_bob). */
    protected function type(): string
    {
        return EvolutionGoService::TYPE;
    }

    public function channel(Request $request, string $channelId, string $secret): JsonResponse
    {
        if (! preg_match('/^[0-9a-f-]{36}$/i', $channelId)) {
            return response()->json(['error' => 'not found'], 404);
        }
        $channel = Store::system()->first('channels', ['id' => $channelId, 'type' => $this->type()]);
        if (! $channel) {
            return response()->json(['error' => 'not found'], 404);
        }
        $creds = ChannelCredentials::get($channel);
        if (empty($creds['webhook_secret']) || ! hash_equals($creds['webhook_secret'], $secret)) {
            return response()->json(['error' => 'forbidden'], 403);
        }

        return $this->accept($request, $channel, $creds);
    }

    public function global(Request $request): JsonResponse
    {
        $instanceId = (string) $request->input('instanceId', '');
        if ($instanceId === '') {
            return response()->json(['ok' => true, 'ignored' => 'sem instanceId']);
        }
        $channel = Store::system()->first('channels', ['type' => $this->type(), 'config->>instance_id' => $instanceId]);
        if (! $channel) {
            return response()->json(['ok' => true, 'ignored' => 'instância sem canal no OmniFlow']);
        }

        // Este endereço não tem segredo: o token da instância é a única prova de que a chamada veio do
        // motor de WhatsApp. Sem o token certo ninguém injeta mensagens só por conhecer o instanceId.
        $creds = ChannelCredentials::get($channel);
        $token = (string) $request->input('instanceToken', '');
        if (empty($creds['instance_token']) || $token === '' || ! hash_equals((string) $creds['instance_token'], $token)) {
            return response()->json(['error' => 'forbidden'], 403);
        }

        return $this->accept($request, $channel, $creds);
    }

    private function accept(Request $request, array $channel, array $creds): JsonResponse
    {
        $payload = $request->json()->all();
        if (! is_array($payload) || empty($payload['event'])) {
            return response()->json(['error' => 'payload inválido'], 422);
        }
        // O token da instância vem no corpo: confere com o guardado no canal
        $token = (string) ($payload['instanceToken'] ?? '');
        if ($token !== '' && ! empty($creds['instance_token']) && ! hash_equals($creds['instance_token'], $token)) {
            return response()->json(['error' => 'forbidden'], 403);
        }
        unset($payload['instanceToken']);

        $logId = Schema::newId();
        DB::table('webhook_logs')->insert([
            'id' => $logId,
            'gateway' => $this->type(),
            'event_type' => mb_substr((string) $payload['event'], 0, 100),
            'event_id' => mb_substr((string) ($payload['data']['Info']['ID'] ?? $payload['instanceId'] ?? ''), 0, 190),
            'payload' => json_encode(self::slim($payload), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'status' => 'received',
            'retry_count' => 0,
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        $job = new ProcessEvolutionGoWebhook($channel['id'], $payload, $logId);
        if (config('queue.default') === 'sync') {
            dispatch($job)->afterResponse();
        } else {
            dispatch($job->onQueue(config('evolution-go.queue')));
        }

        return response()->json(['ok' => true]);
    }

    /** Não guarda o base64 da mídia no log (pode ter vários MB). */
    private static function slim(array $payload): array
    {
        if (isset($payload['data']['Message']['base64'])) {
            $payload['data']['Message']['base64'] = '[base64 '.strlen((string) $payload['data']['Message']['base64']).' bytes]';
        }
        if (isset($payload['data']['qrcode'])) {
            $payload['data']['qrcode'] = '[qrcode]';
        }

        return $payload;
    }
}
