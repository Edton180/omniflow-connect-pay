<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelWebhooks;
use App\Services\Channels\Drivers\TelegramDriver;
use Illuminate\Http\Request;
use Throwable;

/**
 * Recadastra o webhook dos bots do Telegram da empresa (ex.: depois de mudar o
 * domínio). telegram-webhook {action: update_webhook, tenant_id}
 * telegram-check-online {channel_id?}: situação dos bots (getMe + webhook).
 */
class TelegramWebhook extends ServerFunction
{
    public function __construct(private readonly TelegramDriver $telegram) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenantId = (string) ($request->input('tenant_id') ?: $viewer->primaryTenantId());
        $where = ['tenant_id' => $tenantId, 'type' => 'telegram'];
        if ($id = $request->input('channel_id')) {
            $where['id'] = $id;
        }
        if (! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Acesso negado.', 403);
        }
        $check = $request->route('name') === 'telegram-check-online';
        if (! $check) {
            $this->requireAdmin($viewer, $tenantId);
        }

        $results = [];
        foreach (Store::system()->all('channels', $where) as $channel) {
            try {
                $results[] = ['channel_id' => $channel['id'], 'name' => $channel['name'], 'success' => true] + ($check
                    ? $this->telegram->test($channel)
                    : ['message' => $this->telegram->registerWebhook($channel, ChannelWebhooks::url($channel))]);
            } catch (Throwable $e) {
                $results[] = ['channel_id' => $channel['id'], 'name' => $channel['name'], 'success' => false, 'error' => $e->getMessage()];
            }
        }

        return ['success' => true, 'online' => collect($results)->contains('connected', true), 'channels' => $results];
    }
}
