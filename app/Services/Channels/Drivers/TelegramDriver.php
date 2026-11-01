<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelException;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\WebhookResult;
use App\Support\MediaStorage;
use Illuminate\Http\Request;

/**
 * Telegram (bot). Configuração do canal: bot_token (do @BotFather).
 * O webhook é cadastrado sozinho (setWebhook) com um secret_token conferido a
 * cada chamada.
 */
class TelegramDriver extends Driver implements \App\Services\Channels\MessageActions, \App\Services\Channels\ChannelAdmin
{
    use TelegramAdmin;

    protected string $label = 'Telegram';

    private function token(array $channel): string
    {
        $s = $this->settings($channel);
        $token = $s['bot_token'] ?? $s['access_token'] ?? $s['token'] ?? null;
        if (! $token) {
            throw new ChannelException('Telegram: preencha o token do bot (do @BotFather) no canal.');
        }

        return $token;
    }

    private function api(array $channel, string $method, array $params = [], int $timeout = 30): array
    {
        $res = $this->call(fn () => $this->http($timeout)->post('https://api.telegram.org/bot'.$this->token($channel).'/'.$method, $params));

        $result = $res['result'] ?? [];

        // Vários métodos devolvem true/número em vez de objeto (deleteMessage, setMyName...)
        return is_array($result) ? $result : ['result' => $result];
    }

    private function chatId(array $contact): string
    {
        return $this->recipientFrom($contact, ['telegram_chat_id', 'telegram_id'], false);
    }

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        $chat = $this->chatId($contact);
        if (! empty($options['reply_to'])) {
            $options['reply_parameters'] = ['message_id' => (int) self::messagePart((string) $options['reply_to']), 'allow_sending_without_reply' => true];
        }
        unset($options['reply_to'], $options['tag']);
        $res = $this->api($channel, 'sendMessage', ['chat_id' => $chat, 'text' => $text] + $options);

        return isset($res['message_id']) ? $chat.':'.$res['message_id'] : null;
    }

    /** IDs do Telegram ficam como "chat:mensagem". */
    private static function messagePart(string $externalId): string
    {
        return str_contains($externalId, ':') ? substr($externalId, strrpos($externalId, ':') + 1) : $externalId;
    }

    public function canPerform(string $action, array $channel): bool
    {
        return in_array($action, ['react', 'delete', 'edit'], true); // bots não marcam como lida
    }

    public function sendReaction(array $channel, array $contact, string $externalId, string $emoji, bool $fromMe = false): void
    {
        $this->api($channel, 'setMessageReaction', [
            'chat_id' => $this->chatId($contact), 'message_id' => (int) self::messagePart($externalId),
            'reaction' => $emoji === '' ? [] : [['type' => 'emoji', 'emoji' => $emoji]],
        ]);
    }

    public function markRead(array $channel, array $contact, string $externalId): void {}

    public function deleteMessage(array $channel, array $contact, string $externalId): void
    {
        $this->api($channel, 'deleteMessage', ['chat_id' => $this->chatId($contact), 'message_id' => (int) self::messagePart($externalId)]);
    }

    public function editMessage(array $channel, array $contact, string $externalId, string $text): void
    {
        $this->api($channel, 'editMessageText', ['chat_id' => $this->chatId($contact), 'message_id' => (int) self::messagePart($externalId), 'text' => $text]);
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        [$method, $field] = match ($mediaType) {
            'image' => ['sendPhoto', 'photo'],
            'video' => ['sendVideo', 'video'],
            'audio' => ['sendAudio', 'audio'],
            'sticker' => ['sendSticker', 'sticker'],
            default => ['sendDocument', 'document'],
        };
        if ($mediaType === 'sticker') {
            $caption = null; // figurinha não tem legenda
        }
        if (in_array(strtolower(pathinfo((string) parse_url($mediaUrl, PHP_URL_PATH), PATHINFO_EXTENSION)), ['ogg', 'oga', 'opus'], true)) {
            [$method, $field] = ['sendVoice', 'voice'];
        }
        $chat = $this->chatId($contact);
        $local = MediaStorage::localPath($mediaUrl);

        if ($local) {
            // Envia o arquivo (o Telegram pode não alcançar o endereço local)
            $res = $this->call(fn () => $this->http(120)
                ->attach($field, MediaStorage::disk()->get($local), $filename ?: basename($local))
                ->post('https://api.telegram.org/bot'.$this->token($channel).'/'.$method, array_filter(['chat_id' => $chat, 'caption' => $caption])));
            $res = $res['result'] ?? [];
        } else {
            $res = $this->api($channel, $method, array_filter(['chat_id' => $chat, $field => $mediaUrl, 'caption' => $caption]), 120);
        }

        return isset($res['message_id']) ? $chat.':'.$res['message_id'] : null;
    }

    public function sendRich(array $channel, array $contact, array $body): ?string
    {
        $chat = $this->chatId($contact);
        $type = $body['type'] ?? 'text';
        $res = match (true) {
            $type === 'action' => $this->api($channel, 'sendChatAction', ['chat_id' => $chat, 'action' => $body['action'] ?? 'typing']) && false,
            $type === 'location' => $this->api($channel, 'sendLocation', ['chat_id' => $chat, 'latitude' => (float) $body['location']['latitude'], 'longitude' => (float) $body['location']['longitude']]),
            $type === 'poll' => $this->api($channel, 'sendPoll', ['chat_id' => $chat, 'question' => mb_substr((string) $body['poll']['question'], 0, 300), 'options' => array_map(fn ($o) => ['text' => mb_substr((string) $o, 0, 100)], array_values(array_slice(array_filter((array) $body['poll']['options']), 0, 10))), 'is_anonymous' => false, 'allows_multiple_answers' => (int) ($body['poll']['max_answers'] ?? 1) > 1]),
            $type === 'contact' && ! empty($body['contact']['phone']) => $this->api($channel, 'sendContact', ['chat_id' => $chat, 'phone_number' => (string) $body['contact']['phone'], 'first_name' => (string) ($body['contact']['name'] ?? $body['contact']['phone'])]),
            ! empty($body['buttons']) => $this->api($channel, 'sendMessage', ['chat_id' => $chat, 'text' => (string) ($body['message'] ?? ''), 'reply_markup' => ['inline_keyboard' => array_map(fn ($b) => [! empty($b['url'])
                ? ['text' => $b['text'] ?? $b['title'] ?? 'Abrir', 'url' => (string) $b['url']]
                : ['text' => $b['text'] ?? $b['title'] ?? '', 'callback_data' => mb_substr((string) ($b['callback_data'] ?? $b['id'] ?? $b['payload'] ?? $b['text'] ?? $b['title'] ?? ''), 0, 64)]], (array) $body['buttons'])]]),
            ! empty($body['listSections']) => $this->api($channel, 'sendMessage', ['chat_id' => $chat, 'text' => (string) ($body['message'] ?? '') ?: 'Escolha uma opção:', 'reply_markup' => ['inline_keyboard' => array_merge(...array_map(fn ($sec) => array_map(fn ($r) => [['text' => mb_substr((string) ($r['title'] ?? ''), 0, 64), 'callback_data' => mb_substr((string) ($r['id'] ?? $r['title'] ?? ''), 0, 64)]], (array) ($sec['rows'] ?? [])), (array) $body['listSections']))]]),
            default => null,
        };
        if ($res === null) {
            return parent::sendRich($channel, $contact, $body);
        }

        return is_array($res) && isset($res['message_id']) ? $chat.':'.$res['message_id'] : null;
    }

    /** Apaga no Telegram pelo chat e id da mensagem (usado pela função delete-telegram-message). */
    public function deleteByChat(array $channel, string $chatId, string $messageId): void
    {
        if (str_contains($messageId, ':')) {
            [$chatId, $messageId] = explode(':', $messageId, 2);
        }
        $this->api($channel, 'deleteMessage', ['chat_id' => $chatId, 'message_id' => (int) $messageId]);
    }

    public function test(array $channel): array
    {
        $me = $this->api($channel, 'getMe', [], 15);
        $hook = $this->api($channel, 'getWebhookInfo', [], 15);

        return [
            'connected' => ! empty($me['id']),
            'name' => $me['first_name'] ?? null,
            'username' => isset($me['username']) ? '@'.$me['username'] : null,
            'webhook_url' => isset($hook['url']) ? preg_replace('#/[A-Za-z0-9]{48}$#', '/•••', $hook['url']) : null,
            'pending_updates' => $hook['pending_update_count'] ?? 0,
            'last_error' => $hook['last_error_message'] ?? null,
        ];
    }

    public function registerWebhook(array $channel, string $url): ?string
    {
        $this->api($channel, 'setWebhook', [
            'url' => $url,
            'secret_token' => ChannelCredentials::get($channel)['webhook_secret'] ?? null,
            'allowed_updates' => ['message', 'edited_message', 'channel_post'],
            'drop_pending_updates' => false,
        ]);

        return 'Webhook cadastrado no Telegram.';
    }

    public function removeWebhook(array $channel): void
    {
        $this->api($channel, 'deleteWebhook');
    }

    public function authenticate(Request $request, array $channel): bool
    {
        $secret = ChannelCredentials::get($channel)['webhook_secret'] ?? '';
        $header = (string) $request->header('X-Telegram-Bot-Api-Secret-Token', '');

        return $header === '' || hash_equals($secret, $header);
    }

    public function parseWebhook(Request $request, array $channel): WebhookResult
    {
        $result = new WebhookResult;
        $m = $request->input('message') ?? $request->input('channel_post');
        if (! is_array($m) || empty($m['chat']['id'])) {
            $result->event = 'ignored';

            return $result;
        }
        $chatId = (string) $m['chat']['id'];
        $from = $m['from'] ?? $m['chat'];
        $name = trim(($from['first_name'] ?? $m['chat']['title'] ?? '').' '.($from['last_name'] ?? '')) ?: ($from['username'] ?? null);

        $text = (string) ($m['text'] ?? $m['caption'] ?? '');
        $mediaType = null;
        $fileId = null;
        $filename = null;
        if (! empty($m['photo'])) {
            $mediaType = 'image';
            $fileId = end($m['photo'])['file_id'] ?? null;
        } else {
            foreach (['video' => 'video', 'voice' => 'audio', 'audio' => 'audio', 'document' => 'document', 'sticker' => 'sticker', 'video_note' => 'video', 'animation' => 'video'] as $node => $kind) {
                if (! empty($m[$node]['file_id'])) {
                    $mediaType = $kind;
                    $fileId = $m[$node]['file_id'];
                    $filename = $m[$node]['file_name'] ?? null;
                    break;
                }
            }
        }
        if (! empty($m['location'])) {
            $mediaType = 'location';
            $text = "https://maps.google.com/?q={$m['location']['latitude']},{$m['location']['longitude']}";
        }
        if (! empty($m['contact'])) {
            $mediaType = 'contact';
            $text = trim(($m['contact']['first_name'] ?? '').' '.($m['contact']['phone_number'] ?? ''));
        }

        $result->add(new InboundMessage(
            channel: $channel,
            externalId: $chatId.':'.$m['message_id'],
            from: $chatId,
            text: $text,
            contactName: $name,
            mediaUrl: $fileId ? $this->download($channel, $fileId, $filename) : null,
            mediaType: $mediaType,
            contactMetadata: array_filter([
                'telegram_chat_id' => $chatId,
                'telegram_user_id' => isset($from['id']) ? (string) $from['id'] : null,
                'telegram_username' => $from['username'] ?? null,
            ]),
            identityKey: 'telegram_chat_id',
        ));

        return $result;
    }

    private function download(array $channel, string $fileId, ?string $filename): ?string
    {
        try {
            $file = $this->api($channel, 'getFile', ['file_id' => $fileId], 20);
        } catch (\Throwable) {
            return null;
        }
        if (empty($file['file_path'])) {
            return null;
        }

        return $this->storeRemoteMedia($channel, 'https://api.telegram.org/file/bot'.$this->token($channel).'/'.$file['file_path'], [], $filename ?: basename($file['file_path']));
    }
}
