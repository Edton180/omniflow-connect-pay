<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * WhatsApp Business API oficial (Cloud API da Meta).
 *
 * Configuração do canal: phone_number_id, access_token (token permanente do
 * usuário do sistema), business_account_id (para modelos), verify_token e
 * app_secret (assinatura dos webhooks).
 */
class WabaDriver extends Driver
{
    public const GRAPH = 'https://graph.facebook.com/v21.0';

    protected string $label = 'WhatsApp oficial';

    private function creds(array $channel): array
    {
        return $this->required($channel, ['phone_number_id' => 'o ID do número', 'access_token' => 'o token de acesso']);
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        return $this->send($channel, $this->to($contact), [
            'type' => 'text',
            'text' => ['body' => $text, 'preview_url' => true],
        ]);
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        $type = in_array($mediaType, ['image', 'video', 'audio', 'document'], true) ? $mediaType : 'document';
        $media = ['link' => $mediaUrl];
        if ($caption && $type !== 'audio') {
            $media['caption'] = $caption;
        }
        if ($type === 'document' && $filename) {
            $media['filename'] = $filename;
        }

        return $this->send($channel, $this->to($contact), ['type' => $type, $type => $media]);
    }

    /** Envia um modelo aprovado (obrigatório fora da janela de 24 h). */
    public function sendTemplate(array $channel, string $to, string $name, string $language = 'pt_BR', array $components = []): ?string
    {
        $template = ['name' => $name, 'language' => ['code' => $language]];
        if ($components) {
            $template['components'] = $components;
        }

        return $this->send($channel, self::digits($to), ['type' => 'template', 'template' => $template]);
    }

    public function sendRich(array $channel, array $contact, array $body): ?string
    {
        $to = $this->to($contact);
        $type = $body['type'] ?? 'text';
        $message = (string) ($body['message'] ?? '');
        if ($type === 'action') {
            return null;
        }
        if ($type === 'location' && isset($body['location']['latitude'])) {
            $l = $body['location'];

            return $this->send($channel, $to, ['type' => 'location', 'location' => array_filter([
                'latitude' => (float) $l['latitude'], 'longitude' => (float) $l['longitude'], 'name' => $l['name'] ?? null, 'address' => $l['address'] ?? null,
            ])]);
        }
        if (! empty($body['buttons'])) {
            return $this->send($channel, $to, ['type' => 'interactive', 'interactive' => [
                'type' => 'button',
                'body' => ['text' => $message ?: ' '],
                'action' => ['buttons' => array_map(fn ($b, $i) => ['type' => 'reply', 'reply' => ['id' => (string) ($b['id'] ?? 'btn_'.$i), 'title' => mb_substr((string) ($b['title'] ?? $b['text'] ?? ''), 0, 20)]], array_slice((array) $body['buttons'], 0, 3), array_keys(array_slice((array) $body['buttons'], 0, 3)))],
            ]]);
        }
        if (! empty($body['listSections'])) {
            return $this->send($channel, $to, ['type' => 'interactive', 'interactive' => [
                'type' => 'list',
                'body' => ['text' => $message ?: ' '],
                'action' => [
                    'button' => mb_substr((string) ($body['listButtonText'] ?? 'Ver opções'), 0, 20),
                    'sections' => array_map(fn ($s) => [
                        'title' => mb_substr((string) ($s['title'] ?? 'Opções'), 0, 24),
                        'rows' => array_map(fn ($r) => array_filter(['id' => mb_substr((string) $r['id'], 0, 200), 'title' => mb_substr((string) $r['title'], 0, 24), 'description' => isset($r['description']) ? mb_substr((string) $r['description'], 0, 72) : null]), (array) ($s['rows'] ?? [])),
                    ], (array) $body['listSections']),
                ],
            ]]);
        }
        if ($type === 'template' && ! empty($body['templateName'])) {
            return $this->sendTemplate($channel, $to, $body['templateName'], $body['languageCode'] ?? $body['language'] ?? 'pt_BR', (array) ($body['components'] ?? []));
        }

        return parent::sendRich($channel, $contact, $body);
    }

    private function send(array $channel, string $to, array $payload): ?string
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->post(self::GRAPH.'/'.$c['phone_number_id'].'/messages', ['messaging_product' => 'whatsapp', 'recipient_type' => 'individual', 'to' => $to] + $payload));

        return $res['messages'][0]['id'] ?? null;
    }

    private function to(array $contact): string
    {
        return self::digits($this->recipientFrom($contact, ['wa_id']));
    }

    public function test(array $channel): array
    {
        $c = $this->creds($channel);
        $res = $this->call(fn () => $this->http()->withToken($c['access_token'])
            ->get(self::GRAPH.'/'.$c['phone_number_id'], ['fields' => 'display_phone_number,verified_name,quality_rating']));

        return ['connected' => true, 'phone' => $res['display_phone_number'] ?? null, 'name' => $res['verified_name'] ?? null, 'quality' => $res['quality_rating'] ?? null];
    }

    // ------------------------------------------------------------- modelos (templates)

    private function waba(array $channel): array
    {
        $c = $this->required($channel, ['access_token' => 'o token de acesso']);
        $id = $c['business_account_id'] ?? $c['waba_id'] ?? null;
        if (! $id) {
            throw new ChannelException('WhatsApp oficial: preencha o ID da conta do WhatsApp Business (business_account_id) no canal.');
        }

        return [$id, $c['access_token']];
    }

    public function listTemplates(array $channel): array
    {
        [$id, $token] = $this->waba($channel);
        $res = $this->call(fn () => $this->http()->withToken($token)->get(self::GRAPH."/{$id}/message_templates", ['limit' => 200]));

        return $res['data'] ?? [];
    }

    public function createTemplate(array $channel, array $template): array
    {
        [$id, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->post(self::GRAPH."/{$id}/message_templates", $template));
    }

    public function deleteTemplate(array $channel, string $name): array
    {
        [$id, $token] = $this->waba($channel);

        return $this->call(fn () => $this->http()->withToken($token)->delete(self::GRAPH."/{$id}/message_templates?name=".rawurlencode($name)));
    }

    // ------------------------------------------------------------- webhook

    public function verifyWebhook(Request $request, array $channel): ?Response
    {
        return self::metaChallenge($request, $this->settings($channel));
    }

    public function authenticate(Request $request, array $channel): bool
    {
        return self::metaSignature($request, $this->settings($channel)['app_secret'] ?? null);
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $s = $this->settings($channel);
        foreach ((array) $request->input('entry', []) as $entry) {
            foreach ((array) ($entry['changes'] ?? []) as $change) {
                $value = $change['value'] ?? [];
                if (! empty($s['phone_number_id']) && ($value['metadata']['phone_number_id'] ?? $s['phone_number_id']) !== $s['phone_number_id']) {
                    continue; // outro número do mesmo app
                }
                $names = [];
                foreach ((array) ($value['contacts'] ?? []) as $c) {
                    $names[$c['wa_id'] ?? ''] = $c['profile']['name'] ?? null;
                }
                foreach ((array) ($value['messages'] ?? []) as $m) {
                    $result->add($this->inbound($channel, $s, $m, $names[$m['from'] ?? ''] ?? null));
                }
                foreach ((array) ($value['statuses'] ?? []) as $st) {
                    $result->status((string) ($st['id'] ?? ''), (string) ($st['status'] ?? ''));
                    $result->event = 'status';
                }
            }
        }

        return $result;
    }

    private function inbound(array $channel, array $s, array $m, ?string $name): InboundMessage
    {
        $type = $m['type'] ?? 'text';
        $text = '';
        $mediaUrl = null;
        $mediaType = null;
        switch ($type) {
            case 'text':
                $text = (string) ($m['text']['body'] ?? '');
                break;
            case 'image': case 'video': case 'audio': case 'document': case 'sticker':
                $node = $m[$type] ?? [];
                $text = (string) ($node['caption'] ?? '');
                $mediaType = $type;
                if (! empty($node['id']) && ! empty($s['access_token'])) {
                    $mediaUrl = $this->downloadMedia($channel, $s['access_token'], $node['id'], $node['filename'] ?? null);
                }
                break;
            case 'location':
                $loc = $m['location'] ?? [];
                $mediaType = 'location';
                $text = trim(($loc['name'] ?? '').' '.($loc['address'] ?? '')."\nhttps://maps.google.com/?q={$loc['latitude']},{$loc['longitude']}");
                break;
            case 'contacts':
                $mediaType = 'contact';
                $c = $m['contacts'][0] ?? [];
                $text = trim(($c['name']['formatted_name'] ?? '').' '.($c['phones'][0]['phone'] ?? ''));
                break;
            case 'button':
                $text = (string) ($m['button']['text'] ?? '');
                break;
            case 'interactive':
                $i = $m['interactive'] ?? [];
                $text = (string) ($i['button_reply']['title'] ?? $i['list_reply']['title'] ?? '');
                break;
            case 'reaction':
                $text = (string) ($m['reaction']['emoji'] ?? '');
                break;
        }

        return new InboundMessage(
            channel: $channel,
            externalId: (string) $m['id'],
            from: self::digits($m['from'] ?? ''),
            text: $text,
            contactName: $name,
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            contactMetadata: ['wa_id' => $m['from'] ?? null],
        );
    }

    private function downloadMedia(array $channel, string $token, string $mediaId, ?string $filename): ?string
    {
        try {
            $info = $this->http(20)->withToken($token)->get(self::GRAPH.'/'.$mediaId)->json();
        } catch (\Throwable) {
            return null;
        }
        if (empty($info['url'])) {
            return null;
        }

        return $this->storeRemoteMedia($channel, $info['url'], ['Authorization' => 'Bearer '.$token], $filename);
    }

    // ------------------------------------------------------------- apoio Meta (WhatsApp, Facebook, Instagram)

    /** GET ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=... */
    public static function metaChallenge(Request $request, array $settings): Response
    {
        $expected = (string) ($settings['verify_token'] ?? '');
        if ($request->query('hub_mode', $request->query('hub.mode')) === 'subscribe'
            && $expected !== ''
            && hash_equals($expected, (string) $request->query('hub_verify_token', $request->query('hub.verify_token')))) {
            return response((string) $request->query('hub_challenge', $request->query('hub.challenge')), 200, ['Content-Type' => 'text/plain']);
        }

        return response('forbidden', 403);
    }

    /** Assinatura X-Hub-Signature-256 (só confere quando o App Secret foi informado). */
    public static function metaSignature(Request $request, ?string $appSecret): bool
    {
        if (! $appSecret) {
            return true;
        }
        $header = (string) $request->header('X-Hub-Signature-256', '');

        return $header !== '' && hash_equals('sha256='.hash_hmac('sha256', $request->getContent(), $appSecret), $header);
    }
}
