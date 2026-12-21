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
 * Facebook Messenger (tipo "facebook") e Instagram Direct (tipo "instagram"),
 * pela Graph API com o token da página.
 *
 * Configuração: page_id, page_access_token (ou access_token), verify_token,
 * app_secret e, no Instagram, instagram_account_id.
 */
class MetaMessengerDriver extends Driver implements \App\Services\Channels\MessageActions, \App\Services\Channels\ChannelAdmin
{
    use MetaMessengerAdmin;

    protected string $label = 'Meta';

    private function isInstagram(array $channel): bool
    {
        return ($channel['type'] ?? '') === 'instagram';
    }

    private function creds(array $channel): array
    {
        $this->label = $this->isInstagram($channel) ? 'Instagram' : 'Facebook';
        $s = $this->settings($channel);
        $s['token'] = $s['page_access_token'] ?? $s['access_token'] ?? null;
        if (empty($s['token'])) {
            throw new ChannelException("{$this->label}: preencha o token de acesso da página no canal.");
        }

        return $s;
    }

    private function recipient(array $channel, array $contact): string
    {
        return $this->recipientFrom($contact, $this->isInstagram($channel) ? ['instagram_id', 'instagram_psid'] : ['facebook_psid', 'facebook_id'], false);
    }

    private function send(array $channel, array $contact, array $message, array $options = []): ?string
    {
        $s = $this->creds($channel);
        $node = $this->isInstagram($channel) ? ($s['instagram_account_id'] ?? $s['page_id'] ?? 'me') : ($s['page_id'] ?? 'me');
        // Fora das 24 h a Meta só aceita a etiqueta HUMAN_AGENT (até 7 dias após a última mensagem do cliente)
        $type = ! empty($options['tag']) ? ['messaging_type' => 'MESSAGE_TAG', 'tag' => $options['tag']] : ['messaging_type' => 'RESPONSE'];
        if (! empty($options['reply_to'])) {
            $message['reply_to'] = ['mid' => (string) $options['reply_to']];
        }
        $res = $this->call(fn () => $this->http()->withToken($s['token'])->post(WabaDriver::graph()."/{$node}/messages", [
            'recipient' => ['id' => $this->recipient($channel, $contact)],
            'message' => $message,
        ] + $type));

        return $res['message_id'] ?? null;
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        return $this->send($channel, $contact, ['text' => $text], $options);
    }

    public function canPerform(string $action, array $channel): bool
    {
        return $action === 'read';
    }

    public function sendReaction(array $channel, array $contact, string $externalId, string $emoji, bool $fromMe = false): void
    {
        throw new \App\Services\Channels\ChannelException('Reações não estão disponíveis pela API do '.$this->label.'.');
    }

    /** Mostra "visto" para o cliente. */
    public function markRead(array $channel, array $contact, string $externalId): void
    {
        $s = $this->creds($channel);
        $node = $this->isInstagram($channel) ? ($s['instagram_account_id'] ?? $s['page_id'] ?? 'me') : ($s['page_id'] ?? 'me');
        $this->http(10)->withToken($s['token'])->post(WabaDriver::graph()."/{$node}/messages", [
            'recipient' => ['id' => $this->recipient($channel, $contact)], 'sender_action' => 'mark_seen',
        ]);
    }

    public function deleteMessage(array $channel, array $contact, string $externalId): void
    {
        throw new \App\Services\Channels\ChannelException('A API do '.$this->label.' não permite apagar mensagens enviadas.');
    }

    public function editMessage(array $channel, array $contact, string $externalId, string $text): void
    {
        throw new \App\Services\Channels\ChannelException('A API do '.$this->label.' não permite editar mensagens enviadas.');
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        // Messenger e Instagram não recebem figurinha de terceiros: vai como imagem
        $type = $mediaType === 'sticker' ? 'image' : (in_array($mediaType, ['image', 'video', 'audio'], true) ? $mediaType : 'file');
        $id = $this->send($channel, $contact, ['attachment' => ['type' => $type, 'payload' => ['url' => $mediaUrl, 'is_reusable' => true]]]);
        if ($caption) {
            $this->send($channel, $contact, ['text' => $caption]);
        }

        return $id;
    }

    public function sendRich(array $channel, array $contact, array $body): ?string
    {
        $type = $body['type'] ?? 'text';
        if ($type === 'action') {
            $s = $this->creds($channel);
            $node = $this->isInstagram($channel) ? ($s['instagram_account_id'] ?? $s['page_id'] ?? 'me') : ($s['page_id'] ?? 'me');
            $this->call(fn () => $this->http(10)->withToken($s['token'])->post(WabaDriver::graph()."/{$node}/messages", [
                'recipient' => ['id' => $this->recipient($channel, $contact)],
                'sender_action' => in_array($body['action'] ?? '', ['typing_on', 'typing_off', 'mark_seen'], true) ? $body['action'] : 'typing_on',
            ]));

            return null;
        }
        if (! empty($body['buttons']) && ! $this->isInstagram($channel)) {
            return $this->send($channel, $contact, ['attachment' => ['type' => 'template', 'payload' => [
                'template_type' => 'button',
                'text' => mb_substr((string) ($body['message'] ?? ' '), 0, 640),
                'buttons' => array_map(fn ($b) => ! empty($b['url'])
                    ? ['type' => 'web_url', 'title' => mb_substr((string) ($b['title'] ?? 'Abrir'), 0, 20), 'url' => (string) $b['url']]
                    : ['type' => 'postback', 'title' => mb_substr((string) ($b['title'] ?? $b['text'] ?? ''), 0, 20), 'payload' => (string) ($b['id'] ?? $b['payload'] ?? $b['title'] ?? '')], array_slice((array) $body['buttons'], 0, 3)),
            ]]]);
        }
        if (! empty($body['listSections']) && empty($body['buttons'])) {
            // lista vira respostas rápidas (até 13)
            $rows = array_merge(...array_map(fn ($sec) => (array) ($sec['rows'] ?? []), (array) $body['listSections']));
            $body['buttons'] = array_map(fn ($r) => ['title' => $r['title'] ?? '', 'payload' => $r['id'] ?? $r['title'] ?? ''], $rows);

            return $this->send($channel, $contact, [
                'text' => (string) ($body['message'] ?? '') ?: 'Escolha uma opção:',
                'quick_replies' => array_map(fn ($b) => ['content_type' => 'text', 'title' => mb_substr((string) $b['title'], 0, 20), 'payload' => (string) $b['payload']], array_slice($body['buttons'], 0, 13)),
            ]);
        }
        if (! empty($body['buttons'])) {
            // Instagram: respostas rápidas
            return $this->send($channel, $contact, [
                'text' => (string) ($body['message'] ?? ' '),
                'quick_replies' => array_map(fn ($b) => ['content_type' => 'text', 'title' => mb_substr((string) ($b['title'] ?? $b['text'] ?? ''), 0, 20), 'payload' => (string) ($b['payload'] ?? $b['title'] ?? '')], array_slice((array) $body['buttons'], 0, 13)),
            ]);
        }

        return parent::sendRich($channel, $contact, $body);
    }

    public function test(array $channel): array
    {
        $s = $this->creds($channel);
        if ($this->isInstagram($channel) && ! empty($s['instagram_account_id'])) {
            $res = $this->call(fn () => $this->http(15)->withToken($s['token'])->get(WabaDriver::graph().'/'.$s['instagram_account_id'], ['fields' => 'id,username,name']));

            return ['connected' => true, 'name' => $res['name'] ?? null, 'username' => isset($res['username']) ? '@'.$res['username'] : null];
        }
        $res = $this->call(fn () => $this->http(15)->withToken($s['token'])->get(WabaDriver::graph().'/me', ['fields' => 'id,name']));

        return ['connected' => true, 'name' => $res['name'] ?? null, 'page_id' => $res['id'] ?? null];
    }

    /** Inscreve a página para receber mensagens no app (necessário no Messenger). */
    public function registerWebhook(array $channel, string $url): ?string
    {
        $s = $this->creds($channel);
        if (empty($s['page_id'])) {
            return null;
        }
        $this->call(fn () => $this->http()->withToken($s['token'])->post(WabaDriver::graph()."/{$s['page_id']}/subscribed_apps", [
            'subscribed_fields' => 'messages,messaging_postbacks,message_deliveries,message_reads,message_echoes',
        ]));

        return 'Página inscrita no app. Cadastre também a URL e o token de verificação no painel do app da Meta.';
    }

    public function verifyWebhook(Request $request, array $channel): ?Response
    {
        return WabaDriver::metaChallenge($request, $this->settings($channel));
    }

    public function authenticate(Request $request, array $channel): bool
    {
        return WabaDriver::metaSignature($request, $this->settings($channel)['app_secret'] ?? null);
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $instagram = $this->isInstagram($channel);
        $s = $this->settings($channel);
        $ownIds = array_filter([$s['page_id'] ?? null, $s['instagram_account_id'] ?? null]);

        foreach ((array) $request->input('entry', []) as $entry) {
            foreach ((array) ($entry['messaging'] ?? []) as $ev) {
                $sender = (string) ($ev['sender']['id'] ?? '');
                if (isset($ev['delivery'])) {
                    foreach ((array) ($ev['delivery']['mids'] ?? []) as $mid) {
                        $result->status((string) $mid, 'delivered');
                    }
                    $result->event = 'status';

                    continue;
                }
                if (isset($ev['reaction']['mid'])) {
                    $result->reaction((string) $ev['reaction']['mid'], ($ev['reaction']['action'] ?? 'react') === 'unreact' ? '' : (string) ($ev['reaction']['emoji'] ?? ''));
                    $result->event = 'reaction';

                    continue;
                }
                if (isset($ev['read']['mid'])) {
                    $result->status((string) $ev['read']['mid'], 'read');
                    $result->event = 'status';

                    continue;
                }
                $m = $ev['message'] ?? null;
                if (! is_array($m) && isset($ev['postback'])) {
                    $m = ['mid' => 'pb_'.($ev['timestamp'] ?? microtime(true)).'_'.$sender, 'text' => $ev['postback']['title'] ?? $ev['postback']['payload'] ?? ''];
                }
                if (! is_array($m) || empty($m['mid'])) {
                    continue;
                }
                $echo = ! empty($m['is_echo']) || in_array($sender, $ownIds, true);
                $userId = $echo ? (string) ($ev['recipient']['id'] ?? '') : $sender;
                if ($userId === '') {
                    continue;
                }

                $mediaUrl = null;
                $mediaType = null;
                foreach ((array) ($m['attachments'] ?? []) as $att) {
                    $kind = $att['type'] ?? 'file';
                    $url = $att['payload']['url'] ?? null;
                    if ($kind === 'location') {
                        $c = $att['payload']['coordinates'] ?? [];
                        $mediaType = 'location';
                        $m['text'] = "https://maps.google.com/?q={$c['lat']},{$c['long']}";
                    } elseif ($url) {
                        $mediaType = match ($kind) {
                            'image' => 'image', 'sticker' => 'sticker', 'video' => 'video', 'audio' => 'audio', default => 'document'
                        };
                        $mediaUrl = $this->storeRemoteMedia($channel, $url) ?? $url;
                    }
                    break;
                }
                $profile = $echo ? [] : $this->profile($channel, $userId);
                $key = $instagram ? 'instagram_id' : 'facebook_psid';

                $result->add(new InboundMessage(
                    channel: $channel,
                    externalId: (string) $m['mid'],
                    from: $userId,
                    text: (string) ($m['text'] ?? ''),
                    contactName: $profile['name'] ?? null,
                    mediaUrl: $mediaUrl,
                    mediaType: $mediaType,
                    fromMe: $echo,
                    avatarUrl: $profile['avatar'] ?? null,
                    contactMetadata: array_filter([$key => $userId, 'instagram_username' => $profile['username'] ?? null]),
                    identityKey: $key,
                ));
            }
        }

        return $result;
    }

    /** Nome e foto do usuário (melhor esforço: exige permissão no app). */
    private function profile(array $channel, string $userId): array
    {
        try {
            $s = $this->creds($channel);
            $fields = $this->isInstagram($channel) ? 'name,username,profile_pic' : 'first_name,last_name,profile_pic';
            $res = $this->http(10)->withToken($s['token'])->get(WabaDriver::graph().'/'.$userId, ['fields' => $fields]);
            if ($res->failed()) {
                return [];
            }
            $p = $res->json();
            $name = $p['name'] ?? trim(($p['first_name'] ?? '').' '.($p['last_name'] ?? ''));

            return ['name' => $name ?: ($p['username'] ?? null), 'username' => $p['username'] ?? null, 'avatar' => $p['profile_pic'] ?? null];
        } catch (\Throwable) {
            return [];
        }
    }
}
