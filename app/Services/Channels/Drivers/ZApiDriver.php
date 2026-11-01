<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use Illuminate\Http\Request;

/**
 * Z-API (WhatsApp). Configuração do canal: instance_id, token e client_token
 * (token de segurança da conta, quando ativado no painel da Z-API).
 */
class ZApiDriver extends Driver implements \App\Services\Channels\MessageActions
{
    protected string $label = 'Z-API';

    private function api(array $channel, int $timeout = 30)
    {
        $c = $this->required($channel, ['instance_id' => 'o ID da instância', 'token' => 'o token da instância']);
        $req = $this->http($timeout)->baseUrl('https://api.z-api.io/instances/'.rawurlencode($c['instance_id']).'/token/'.rawurlencode($c['token']));

        return ! empty($c['client_token']) ? $req->withHeaders(['Client-Token' => $c['client_token']]) : $req;
    }

    private function to(array $contact): string
    {
        $id = $this->recipientFrom($contact, ['zapi_phone']);

        return str_contains($id, '-group') ? $id : self::digits($id);
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        $body = ['phone' => $this->to($contact), 'message' => $text];
        if (! empty($options['reply_to'])) {
            $body['messageId'] = (string) $options['reply_to']; // responde citando a mensagem
        }
        $res = $this->call(fn () => $this->api($channel)->post('/send-text', $body));

        return $res['messageId'] ?? $res['zaapId'] ?? null;
    }

    public function canPerform(string $action, array $channel): bool
    {
        return in_array($action, ['react', 'read', 'delete', 'edit'], true);
    }

    public function sendReaction(array $channel, array $contact, string $externalId, string $emoji, bool $fromMe = false): void
    {
        $path = $emoji === '' ? '/send-remove-reaction' : '/send-reaction';
        $this->call(fn () => $this->api($channel)->post($path, array_filter(['phone' => $this->to($contact), 'messageId' => $externalId, 'reaction' => $emoji ?: null])));
    }

    public function markRead(array $channel, array $contact, string $externalId): void
    {
        $this->call(fn () => $this->api($channel, 10)->post('/read-message', ['phone' => $this->to($contact), 'messageId' => $externalId]));
    }

    public function deleteMessage(array $channel, array $contact, string $externalId): void
    {
        $this->call(fn () => $this->api($channel)->delete('/messages?'.http_build_query(['messageId' => $externalId, 'phone' => $this->to($contact), 'owner' => 'true'])));
    }

    public function editMessage(array $channel, array $contact, string $externalId, string $text): void
    {
        $this->call(fn () => $this->api($channel)->post('/send-text', ['phone' => $this->to($contact), 'message' => $text, 'editMessageId' => $externalId]));
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        $to = $this->to($contact);
        [$endpoint, $payload] = match ($mediaType) {
            'image' => ['/send-image', ['phone' => $to, 'image' => $mediaUrl, 'caption' => $caption]],
            'video' => ['/send-video', ['phone' => $to, 'video' => $mediaUrl, 'caption' => $caption]],
            'audio' => ['/send-audio', ['phone' => $to, 'audio' => $mediaUrl]],
            default => ['/send-document/'.(strtolower(pathinfo((string) ($filename ?: parse_url($mediaUrl, PHP_URL_PATH)), PATHINFO_EXTENSION)) ?: 'pdf'),
                ['phone' => $to, 'document' => $mediaUrl, 'fileName' => $filename, 'caption' => $caption]],
        };
        $res = $this->call(fn () => $this->api($channel, 60)->post($endpoint, array_filter($payload)));

        return $res['messageId'] ?? $res['zaapId'] ?? null;
    }

    public function test(array $channel): array
    {
        $res = $this->call(fn () => $this->api($channel, 15)->get('/status'));

        return ['connected' => (bool) ($res['connected'] ?? false), 'state' => ($res['connected'] ?? false) ? 'open' : ($res['error'] ?? 'disconnected')];
    }

    public function registerWebhook(array $channel, string $url): ?string
    {
        $this->call(fn () => $this->api($channel)->put('/update-every-webhooks', ['value' => $url, 'notifySentByMe' => true]));

        return 'Webhooks cadastrados na Z-API.';
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $type = (string) $request->input('type', '');
        $result->event = $type ?: 'unknown';

        if ($type === 'MessageStatusCallback') {
            $status = match (strtoupper((string) $request->input('status'))) {
                'SENT' => 'sent',
                'RECEIVED', 'DELIVERED' => 'delivered',
                'READ', 'READ_BY_ME', 'PLAYED' => 'read',
                'FAILED' => 'failed',
                default => '',
            };
            foreach ((array) $request->input('ids', [$request->input('id')]) as $id) {
                $result->status((string) $id, $status);
            }

            return $result;
        }
        if ($type !== 'ReceivedCallback' || $request->boolean('isStatusReply') || ! $request->filled('messageId')) {
            return $result;
        }
        if ($request->filled('reaction.referencedMessage.messageId')) {
            return $result->reaction((string) $request->input('reaction.referencedMessage.messageId'), (string) $request->input('reaction.value', ''));
        }

        $text = (string) $request->input('text.message', '');
        $mediaType = null;
        $mediaUrl = null;
        $filename = null;
        foreach (['image' => 'imageUrl', 'video' => 'videoUrl', 'audio' => 'audioUrl', 'document' => 'documentUrl', 'sticker' => 'stickerUrl'] as $kind => $field) {
            if ($url = $request->input("{$kind}.{$field}")) {
                $mediaType = $kind;
                $text = $text ?: (string) $request->input("{$kind}.caption", '');
                $filename = $request->input("{$kind}.fileName");
                $mediaUrl = $this->storeRemoteMedia($channel, $url, [], $filename) ?? $url;
                break;
            }
        }
        if ($request->filled('location.latitude')) {
            $mediaType = 'location';
            $text = 'https://maps.google.com/?q='.$request->input('location.latitude').','.$request->input('location.longitude');
        }
        $phone = (string) $request->input('phone');
        $isGroup = $request->boolean('isGroup');

        $result->add(new InboundMessage(
            channel: $channel,
            externalId: (string) $request->input('messageId'),
            from: $isGroup ? $phone : self::digits($phone),
            text: $text,
            contactName: $isGroup ? $request->input('chatName') : ($request->input('senderName') ?: $request->input('chatName')),
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            fromMe: $request->boolean('fromMe'),
            avatarUrl: $request->input('photo') ?: $request->input('senderPhoto'),
            contactMetadata: ['zapi_phone' => $phone, 'is_group' => $isGroup],
        ));

        return $result;
    }
}
