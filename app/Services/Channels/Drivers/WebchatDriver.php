<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\WebhookResult;
use Illuminate\Http\Request;

/**
 * Chat do site (widget public/webchat.js). Não há provedor externo: o visitante
 * busca as respostas em /api/webchat, então "enviar" é só marcar como enviada.
 */
class WebchatDriver extends Driver
{
    protected string $label = 'Chat do site';

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        return null;
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        return null;
    }

    public function test(array $channel): array
    {
        return ['connected' => true, 'embed' => rtrim((string) config('app.url'), '/').'/webchat.js'];
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        return new WebhookResult;
    }
}
