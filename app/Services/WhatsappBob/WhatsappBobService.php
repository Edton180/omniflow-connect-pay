<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\WhatsappBob;

use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Canal "whatsapp_bob": API WhatsApp BOB (motor próprio sobre a whatsmeow). As rotas têm o mesmo formato das da Evolution Go,
 * então todo o ciclo (QR Code, pareamento, envio, figurinhas, webhooks) é reaproveitado, só com outro
 * servidor (config/whatsapp-bob.php) e outro endereço de webhook.
 */
class WhatsappBobService extends EvolutionGoService
{
    public const TYPE = 'whatsapp_bob';

    public const CONFIG = 'whatsapp-bob';

    public const WEBHOOK_PATH = 'whatsapp-bob';

    public const LABEL = 'API WhatsApp BOB';

    public const ENV = 'WHATSAPP_BOB';

    /**
     * Canal novo no servidor do OmniFlow já nasce com as chamadas de voz e vídeo ligadas: antes
     * elas ficavam desligadas e escondidas em Conexão, e a tela Chamadas dizia que a BOB não
     * estava configurada. Quem desligou (calls_enabled = false) continua desligado.
     */
    public function ensureInstance(array $channel): array
    {
        $before = $channel['config']['instance_id'] ?? null;
        $channel = parent::ensureInstance($channel);
        $config = $channel['config'] ?? [];
        if (empty($config['instance_id']) || $config['instance_id'] === $before
            || ($config['server'] ?? 'local') === 'custom' || array_key_exists('calls_enabled', $config)) {
            return $channel;
        }
        try {
            $this->clientFor($channel)->request($this->token($channel), 'post', '/call/settings', ['enabled' => true]);
            $channel = $this->mergeConfig($channel, ['calls_enabled' => true]);
        } catch (Throwable $e) {
            // Servidor sem WebRTC (WEBRTC_* no .env da BOB): o canal funciona, só sem chamadas
            Log::info('API WhatsApp BOB: chamadas não ligadas no canal novo', ['channel' => $channel['id'] ?? null, 'error' => $e->getMessage()]);
        }

        return $channel;
    }
}
