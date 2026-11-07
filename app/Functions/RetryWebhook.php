<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Jobs\ProcessChannelWebhook;
use App\Jobs\ProcessEvolutionGoWebhook;
use App\Services\Channels\ChannelManager;
use App\Services\Payments\PaymentWebhooks;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * retry-webhook {log_id}: reprocessa um webhook registrado em webhook_logs
 * (canais, Evolution Go e gateways de pagamento). Só o administrador do sistema.
 */
class RetryWebhook extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $log = DB::table('webhook_logs')->where('id', (string) $request->input('log_id'))->first();
        if (! $log) {
            $this->fail('Registro não encontrado.', 404);
        }
        $payload = json_decode((string) $log->payload, true) ?: [];
        if (! empty($payload['truncated'])) {
            $this->fail('O corpo deste webhook era grande demais e não foi guardado; peça o reenvio ao provedor.');
        }
        DB::table('webhook_logs')->where('id', $log->id)->update([
            'status' => 'retrying',
            'retry_count' => (int) $log->retry_count + 1,
            'last_retry_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        if (in_array($log->gateway, ['evolution_go', 'whatsapp_bob'], true)) {
            $channelId = Store::system()->first('channels', ['type' => $log->gateway, 'config->>instance_id' => (string) ($payload['instanceId'] ?? '')])['id'] ?? null;
            if (! $channelId) {
                $this->fail('Canal da Evolution Go não encontrado para este evento.');
            }
            dispatch_sync(new ProcessEvolutionGoWebhook($channelId, $payload, $log->id));

            return ['success' => true];
        }
        if (in_array($log->gateway, ChannelManager::types(), true)) {
            $channel = Store::system()->find('channels', (string) $log->event_id);
            if (! $channel) {
                $this->fail('O canal deste webhook não existe mais.');
            }
            dispatch_sync(new ProcessChannelWebhook($channel['id'], [
                'uri' => url('/api/webhooks/canais/'.$channel['id'].'/retry'),
                'params' => in_array($channel['type'], ['twilio', 'twilio_sms'], true) ? $payload : [],
                'query' => [],
                'content' => json_encode($payload),
                'content_type' => in_array($channel['type'], ['twilio', 'twilio_sms'], true) ? 'application/x-www-form-urlencoded' : 'application/json',
            ], $log->id));

            return ['success' => true];
        }
        if (class_exists(PaymentWebhooks::class)) {
            app(PaymentWebhooks::class)->retry($log, $payload);

            return ['success' => true];
        }
        $this->fail('Este tipo de webhook não pode ser reprocessado.');
    }
}
