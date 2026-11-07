<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use Carbon\CarbonImmutable;

/** Horário de atendimento configurado no canal (aba "Horário" da tela de canais). */
class BusinessHours
{
    private const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

    private const OFFLINE_DEFAULTS = [
        'telegram' => '🌙 Estamos offline.',
        'evolution_go' => '🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.',
        'whatsapp_bob' => '🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.',
        'zapi' => '🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.',
        'waba' => '🌙 WhatsApp fora do horário.',
        'whatsapp' => '🌙 WhatsApp fora do horário.',
        'facebook' => '🌙 Messenger fora do horário.',
        'instagram' => '🌙 Instagram fora do horário.',
        'twilio' => '🌙 Atendimento indisponível.',
        'webchat' => '🌙 Estamos fora do horário.',
    ];

    public static function isOpen(array $channel, ?CarbonImmutable $now = null): bool
    {
        $bh = $channel['business_hours'] ?? ($channel['chatbot_config']['business_hours'] ?? null);
        if (! is_array($bh) || empty($bh['enabled'])) {
            return true;
        }
        $tz = $bh['timezone'] ?? config('app.business_timezone', 'America/Sao_Paulo');
        $now = ($now ?? CarbonImmutable::now())->setTimezone($tz);
        $day = $bh[self::DAYS[$now->dayOfWeek]] ?? null;
        if (! is_array($day) || empty($day['enabled'])) {
            return false;
        }
        [$sh, $sm] = array_map('intval', explode(':', (string) ($day['start'] ?? '00:00')) + [0, 0]);
        [$eh, $em] = array_map('intval', explode(':', (string) ($day['end'] ?? '23:59')) + [0, 0]);
        $minutes = $now->hour * 60 + $now->minute;

        return $minutes >= $sh * 60 + $sm && $minutes <= $eh * 60 + $em;
    }

    public static function offlineMessage(array $channel): string
    {
        $type = strtolower((string) ($channel['type'] ?? ''));

        return ($channel['chatbot_config']['offline_message'] ?? null)
            ?: ($channel['config']['offline_message'] ?? null)
            ?: (self::OFFLINE_DEFAULTS[$type] ?? '🌙 Estamos fora do horário de atendimento.');
    }
}
