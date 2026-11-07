<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Support\Str;

/**
 * Endereço de webhook de cada canal: /api/webhooks/canais/{id}/{segredo}.
 * O segredo é gerado na primeira vez e guardado criptografado no canal.
 */
class ChannelWebhooks
{
    public static function secret(array &$channel): string
    {
        $creds = ChannelCredentials::get($channel);
        if (empty($creds['webhook_secret'])) {
            $creds['webhook_secret'] = Str::random(48);
            $channel = ChannelCredentials::put($channel, ['webhook_secret' => $creds['webhook_secret']]);
        }

        return $creds['webhook_secret'];
    }

    public static function url(array $channel): string
    {
        if (in_array($channel['type'] ?? null, [EvolutionGoService::TYPE, \App\Services\WhatsappBob\WhatsappBobService::TYPE], true)) {
            return EvolutionGoService::forChannel($channel)->webhookUrl($channel);
        }
        $secret = self::secret($channel);

        return self::base().'/api/webhooks/canais/'.$channel['id'].'/'.$secret;
    }

    /** Endereço público do sistema (APP_URL). */
    public static function base(): string
    {
        return rtrim((string) config('app.url'), '/');
    }

    /** Token de verificação da Meta: o informado no canal ou um gerado. */
    public static function verifyToken(array $channel): string
    {
        $config = $channel['config'] ?? [];
        if (! empty($config['verify_token'])) {
            return (string) $config['verify_token'];
        }
        $token = 'omniflow_'.Str::lower(Str::random(24));
        Store::system()->mergeJson('channels', $channel['id'], 'config', ['verify_token' => $token]);

        return $token;
    }
}
