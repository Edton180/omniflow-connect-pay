<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\Drivers\Driver;
use App\Services\Channels\Drivers\EmailDriver;
use Illuminate\Http\Request;

/**
 * Envio direto por um canal (teste de mensagem, ações da conversa, disparos):
 * send-waba-message, send-telegram-message, send-telegram-media,
 * send-facebook-message, send-instagram-message, send-email-message,
 * send-twilio-message, send-zapi-message, send-evolution-message.
 *
 * Corpo: channelId (ou ticketId), destinatário (to | chatId | recipientId |
 * phone), message, mediaUrl, mediaType, type (action, location, poll, buttons,
 * list, template) e, opcional, messageId da mensagem gravada na conversa.
 */
class ChannelSend extends ServerFunction
{
    /** Nome da ação → tipos de canal aceitos. */
    private const TYPES = [
        'send-waba-message' => ['whatsapp', 'waba'],
        'send-telegram-message' => ['telegram'],
        'send-telegram-media' => ['telegram'],
        'send-facebook-message' => ['facebook', 'instagram'],
        'send-instagram-message' => ['instagram'],
        'send-email-message' => ['email'],
        'send-twilio-message' => ['twilio', 'twilio_sms'],
        'send-zapi-message' => ['zapi'],
        'send-evolution-message' => ['evolution'],
        'send-channel-message' => null,
    ];

    public function __construct(private readonly ChannelManager $channels) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $name = (string) $request->route('name', 'send-channel-message');
        $types = self::TYPES[$name] ?? null;
        $db = Store::system();

        $ticket = ($id = $request->input('ticketId') ?? $request->input('ticket_id')) ? $db->find('tickets', $id) : null;
        $channel = $this->channel($request, $viewer, $types, $ticket);
        if (! $viewer->canAccessTenant($channel['tenant_id'] ?? null)) {
            $this->fail('Canal não encontrado.', 404);
        }
        $contact = $this->contact($request, $channel, $ticket);
        $driver = $this->channels->driver($channel['type']);
        $messageId = $request->input('messageId') ?? $request->input('message_id');

        try {
            $externalId = $this->dispatch($driver, $channel, $contact, $request);
        } catch (ChannelException $e) {
            if ($messageId) {
                $db->update('messages', $messageId, ['status' => 'failed', 'error_message' => mb_substr($e->getMessage(), 0, 500)]);
            }
            $this->fail($e->getMessage());
        }

        if ($messageId && ($msg = $db->find('messages', $messageId)) && $viewer->canAccessTenant($channel['tenant_id'])) {
            $db->update('messages', $msg['id'], ['status' => 'sent', 'external_message_id' => $externalId, 'external_channel' => $channel['type'], 'error_message' => null]);
        }

        return ['success' => true, 'messageId' => $externalId, 'channel' => $channel['type']];
    }

    private function dispatch(object $driver, array $channel, array $contact, Request $r): ?string
    {
        $type = (string) $r->input('type', 'text');
        $text = (string) ($r->input('message') ?? $r->input('text') ?? $r->input('content') ?? '');
        $mediaUrl = $r->input('mediaUrl') ?? $r->input('media_url');

        if ($driver instanceof EmailDriver) {
            return $driver->sendEmail($channel, $contact, $text, $r->input('subject'), $mediaUrl ? [[$mediaUrl, $r->input('fileName')]] : []);
        }
        $rich = in_array($type, ['action', 'location', 'poll', 'interactive', 'template'], true) || $r->filled('buttons') || $r->filled('listSections');
        if ($rich && $driver instanceof Driver) {
            return $driver->sendRich($channel, $contact, $r->all());
        }
        if ($type === 'action') {
            return null; // "digitando" em canal sem suporte
        }
        if ($mediaUrl) {
            return $driver->sendMedia($channel, $contact, $mediaUrl, ChannelManager::mediaKind($r->input('mediaType') ?? $r->input('media_type')), $text !== '' ? $text : null, $r->input('fileName'));
        }
        if (trim($text) === '') {
            $this->fail('Escreva a mensagem.');
        }

        return $driver->sendText($channel, $contact, $text);
    }

    private function channel(Request $r, Viewer $viewer, ?array $types, ?array $ticket): array
    {
        $db = Store::system();
        $id = $r->input('channelId') ?? $r->input('channel_id');
        $channel = $id ? $db->find('channels', $id) : null;
        if (! $channel && $ticket) {
            $channel = $this->channels->channelFor($ticket);
        }
        if (! $channel) {
            $platform = $r->input('platform');
            $want = $types ? ($platform && in_array($platform, $types, true) ? [$platform] : $types) : null;
            $tenant = $ticket['tenant_id'] ?? $viewer->primaryTenantId();
            if ($want && $tenant) {
                $channel = $db->first('channels', ['tenant_id' => $tenant, 'type' => $want, 'status' => 'active'], ['is_default' => 'desc', 'created_at' => 'asc']);
            }
        }
        if (! $channel) {
            $this->fail('Nenhum canal ativo encontrado para este envio. Cadastre o canal em Canais.');
        }
        if ($types && ! in_array($channel['type'], $types, true)) {
            $this->fail('Este canal não é do tipo esperado para o envio.');
        }
        if (! ChannelManager::supports($channel['type'])) {
            $this->fail("Canal do tipo {$channel['type']} não tem envio pelo servidor.");
        }

        return $channel;
    }

    /** Contato do ticket ou um contato avulso montado com o destinatário informado. */
    private function contact(Request $r, array $channel, ?array $ticket): array
    {
        $to = (string) ($r->input('to') ?? $r->input('chatId') ?? $r->input('chat_id') ?? $r->input('recipientId') ?? $r->input('phone') ?? $r->input('number') ?? '');
        if ($to === '' && $ticket && ! empty($ticket['contact_id'])) {
            $contact = Store::system()->find('contacts', $ticket['contact_id']);
            if ($contact) {
                return $contact;
            }
        }
        if ($to === '') {
            $this->fail('Informe o destinatário.');
        }
        $digits = preg_replace('/\D+/', '', $to);

        return [
            'name' => $r->input('name'),
            'phone' => $digits !== '' && ! str_contains($to, '@') ? $digits : null,
            'email' => str_contains($to, '@') ? $to : null,
            'metadata' => [
                'telegram_chat_id' => $to,
                'facebook_psid' => $to,
                'instagram_id' => $to,
                'remote_jid' => str_contains($to, '@g.us') ? $to : null,
            ],
        ];
    }
}
