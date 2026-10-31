<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\ChannelWebhooks;
use App\Services\Channels\ReceivesWebhooks;
use Illuminate\Http\Request;

/**
 * Ferramentas do canal para as telas:
 *  test-channel     {channel_id}            confere as credenciais no provedor
 *  channel-webhook  {channel_id, register}  URL do webhook (e cadastra no provedor)
 */
class ChannelTools extends ServerFunction
{
    public function __construct(private readonly ChannelManager $channels) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $id = $request->input('channel_id') ?? $request->input('channelId');
        $channel = $id ? Store::system()->find('channels', $id) : null;
        if (! $channel || ! $viewer->canAccessTenant($channel['tenant_id'])) {
            $this->fail('Canal não encontrado.', 404);
        }
        if (! ChannelManager::supports($channel['type'])) {
            $this->fail("Canal do tipo {$channel['type']} não tem integração pelo servidor.");
        }
        $driver = $this->channels->driver($channel['type']);

        if ($request->route('name') === 'test-channel') {
            try {
                return ['success' => true] + $driver->test($channel);
            } catch (ChannelException $e) {
                return ['success' => false, 'connected' => false, 'error' => $e->getMessage()];
            }
        }

        // channel-webhook
        $this->requireAdmin($viewer, $channel['tenant_id']);
        $url = ChannelWebhooks::url($channel);
        $channel = Store::system()->find('channels', $channel['id']);
        $out = ['success' => true, 'url' => $url];
        if (in_array($channel['type'], ['whatsapp', 'waba', 'facebook', 'instagram'], true)) {
            $out['verify_token'] = ChannelWebhooks::verifyToken($channel);
        }
        if ($request->boolean('register') && $driver instanceof ReceivesWebhooks) {
            try {
                $out['registered'] = $driver->registerWebhook($channel, $url);
            } catch (ChannelException $e) {
                return $out + ['success' => false, 'error' => $e->getMessage()];
            }
        }

        return $out;
    }
}
