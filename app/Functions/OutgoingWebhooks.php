<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Events\EventBus;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** outgoing-webhooks {action: test, id}: envia um evento de teste para o webhook. */
class OutgoingWebhooks extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $hook = DB::table('webhook_configs')->where('id', (string) $request->input('id'))->first();
        if (! $hook || ! $hook->tenant_id || ! $viewer->isAdminOf($hook->tenant_id)) {
            $this->fail('Webhook não encontrado.', 404);
        }
        $r = app(EventBus::class)->post($hook->webhook_url, [
            'event' => 'test',
            'tenant_id' => $hook->tenant_id,
            'occurred_at' => now()->utc()->toIso8601String(),
            'data' => ['message' => 'Teste de webhook do OmniFlow'],
        ], (string) $hook->webhook_token);
        DB::table('webhook_configs')->where('id', $hook->id)->update([
            'last_status' => $r['status'], 'last_error' => $r['error'], 'last_sent_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        return $r;
    }
}
