<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Data\Store;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use App\Support\MediaStorage;
use Illuminate\Http\Request;

/**
 * Evolution API v2 (servidor do cliente, diferente da Evolution Go nativa).
 *
 * Configuração do canal: server_url, instance_name e api_key (chave global ou
 * da instância).
 */
class EvolutionApiDriver extends Driver
{
    protected string $label = 'Evolution API';

    private function creds(array $channel): array
    {
        $c = $this->required($channel, ['server_url' => 'a URL do servidor', 'instance_name' => 'o nome da instância', 'api_key' => 'a chave da API']);
        $c['server_url'] = rtrim($c['server_url'], '/');

        return $c;
    }

    private function api(array $c, int $timeout = 30)
    {
        return $this->http($timeout)->withHeaders(['apikey' => $c['api_key']])->baseUrl($c['server_url']);
    }

    private function to(array $contact): string
    {
        $jid = $this->recipientFrom($contact, ['remote_jid', 'whatsapp_jid']);

        return str_contains($jid, '@g.us') ? $jid : self::digits($jid);
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->api($c)->post('/message/sendText/'.rawurlencode($c['instance_name']), [
            'number' => $this->to($contact),
            'text' => $text,
        ]));

        return $res['key']['id'] ?? null;
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        $c = $this->creds($channel);
        $instance = rawurlencode($c['instance_name']);
        $to = $this->to($contact);
        // Arquivo deste servidor vai em base64 (o servidor da Evolution pode não alcançar a URL)
        $media = $mediaUrl;
        $mime = null;
        if ($local = MediaStorage::localPath($mediaUrl)) {
            $media = base64_encode(MediaStorage::disk()->get($local));
            $mime = MediaStorage::disk()->mimeType($local) ?: null;
            $filename = $filename ?: basename($local);
        }

        if ($mediaType === 'audio') {
            $res = $this->call(fn () => $this->api($c, 60)->post("/message/sendWhatsAppAudio/{$instance}", ['number' => $to, 'audio' => $media]));

            return $res['key']['id'] ?? null;
        }

        $payload = array_filter([
            'number' => $to,
            'mediatype' => in_array($mediaType, ['image', 'video'], true) ? $mediaType : 'document',
            'media' => $media,
            'caption' => $caption,
            'fileName' => $filename,
            'mimetype' => $mime,
        ]);
        $res = $this->call(fn () => $this->api($c, 60)->post("/message/sendMedia/{$instance}", $payload));

        return $res['key']['id'] ?? null;
    }

    public function test(array $channel): array
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->api($c, 15)->get('/instance/connectionState/'.rawurlencode($c['instance_name'])));
        $state = $res['instance']['state'] ?? $res['state'] ?? 'unknown';

        return ['connected' => $state === 'open', 'state' => $state];
    }

    /** QR Code para conectar a instância. */
    public function connect(array $channel): array
    {
        $c = $this->creds($channel);

        return $this->call(fn () => $this->api($c)->get('/instance/connect/'.rawurlencode($c['instance_name'])));
    }

    public function registerWebhook(array $channel, string $url): ?string
    {
        $c = $this->creds($channel);
        $this->call(fn () => $this->api($c)->post('/webhook/set/'.rawurlencode($c['instance_name']), [
            'webhook' => [
                'enabled' => true,
                'url' => $url,
                'byEvents' => false,
                'base64' => true,
                'events' => ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE'],
            ],
        ]));

        return 'Webhook cadastrado na Evolution API.';
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $event = strtolower(str_replace('_', '.', (string) $request->input('event', '')));
        $result->event = $event ?: 'unknown';
        $data = (array) $request->input('data', []);

        if ($event === 'messages.upsert') {
            foreach (isset($data['key']) ? [$data] : ($data['messages'] ?? []) as $m) {
                if ($in = $this->inbound($channel, (array) $m)) {
                    $result->add($in);
                }
            }
        } elseif ($event === 'messages.update') {
            foreach (isset($data['status']) ? [$data] : $data as $u) {
                $status = match (strtoupper((string) ($u['status'] ?? ''))) {
                    'SERVER_ACK' => 'sent',
                    'DELIVERY_ACK' => 'delivered',
                    'READ', 'PLAYED' => 'read',
                    'ERROR' => 'failed',
                    default => '',
                };
                $result->status((string) ($u['keyId'] ?? $u['key']['id'] ?? ''), $status);
            }
        } elseif ($event === 'connection.update') {
            $state = (string) ($data['state'] ?? '');
            if ($state !== '') {
                Store::system()->mergeJson('channels', $channel['id'], 'config', ['connection_state' => $state]);
                Store::system()->update('channels', $channel['id'], ['status' => $state === 'open' ? 'active' : 'inactive']);
            }
        }

        return $result;
    }

    private function inbound(array $channel, array $m): ?InboundMessage
    {
        $key = $m['key'] ?? [];
        $jid = (string) ($key['remoteJid'] ?? '');
        if ($jid === '' || str_contains($jid, 'status@broadcast') || empty($key['id'])) {
            return null;
        }
        $msg = $m['message'] ?? [];
        $text = (string) ($msg['conversation'] ?? $msg['extendedTextMessage']['text'] ?? '');
        $mediaType = null;
        $mediaUrl = null;
        foreach (['imageMessage' => 'image', 'videoMessage' => 'video', 'audioMessage' => 'audio', 'documentMessage' => 'document', 'stickerMessage' => 'sticker', 'documentWithCaptionMessage' => 'document'] as $node => $kind) {
            if (! isset($msg[$node])) {
                continue;
            }
            $media = $node === 'documentWithCaptionMessage' ? ($msg[$node]['message']['documentMessage'] ?? []) : $msg[$node];
            $mediaType = $kind;
            $text = $text ?: (string) ($media['caption'] ?? '');
            $mediaUrl = $this->media($channel, $m, $media);
            break;
        }
        if (isset($msg['locationMessage'])) {
            $l = $msg['locationMessage'];
            $mediaType = 'location';
            $text = "https://maps.google.com/?q={$l['degreesLatitude']},{$l['degreesLongitude']}";
        }
        if (isset($msg['contactMessage'])) {
            $mediaType = 'contact';
            $text = (string) ($msg['contactMessage']['displayName'] ?? '');
        }
        $isGroup = str_ends_with($jid, '@g.us');

        return new InboundMessage(
            channel: $channel,
            externalId: (string) $key['id'],
            from: $isGroup ? $jid : self::digits(explode('@', $jid)[0]),
            text: $text,
            contactName: $isGroup ? null : ($m['pushName'] ?? null),
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            fromMe: (bool) ($key['fromMe'] ?? false),
            contactMetadata: ['remote_jid' => $jid, 'is_group' => $isGroup],
        );
    }

    /** Mídia: usa o base64 do webhook ou pede ao servidor. */
    private function media(array $channel, array $m, array $media): ?string
    {
        $mime = $media['mimetype'] ?? null;
        $name = $media['fileName'] ?? null;
        $b64 = $m['message']['base64'] ?? null;
        if (! $b64) {
            try {
                $c = $this->creds($channel);
                $res = $this->api($c, 60)->post('/chat/getBase64FromMediaMessage/'.rawurlencode($c['instance_name']), [
                    'message' => ['key' => ['id' => $m['key']['id']]],
                ])->json();
                $b64 = $res['base64'] ?? null;
                $mime = $mime ?: ($res['mimetype'] ?? null);
            } catch (\Throwable) {
                return null;
            }
        }
        if (! $b64) {
            return null;
        }
        $contents = base64_decode(preg_replace('#^data:[^,]+,#', '', $b64), true);

        return $contents === false ? null : $this->storeMediaContents($channel, $contents, $mime, $name);
    }
}
