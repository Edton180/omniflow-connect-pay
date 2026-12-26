<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\EvolutionGo;

use App\Data\Store;
use App\Services\Broadcast\BroadcastService;
use App\Services\Channels\AdReferral;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use App\Support\MediaStorage;
use Illuminate\Support\Facades\Log;

/**
 * Interpreta os eventos da Evolution Go. Formato (conferido no código oficial,
 * pkg/whatsmeow/service/whatsmeow.go):
 *
 *   { "event": "Message", "instanceId": "...", "instanceName": "...",
 *     "instanceToken": "...", "data": { ... } }
 *
 * Eventos tratados: Message, Receipt, Connected, PairSuccess, QRCode, QRTimeout,
 * LoggedOut, Disconnected, ConnectFailure, TemporaryBan, PushName, Picture e, na API WhatsApp BOB,
 * CallRinging, CallConnected, CallMedia e CallEnded (chamadas pelo navegador, CallService).
 */
class WebhookProcessor
{
    /** Ordem dos status: nunca volta de "lida" para "entregue". */
    private const STATUS_RANK = ['sending' => 0, 'failed' => 0, 'sent' => 1, 'delivered' => 2, 'read' => 3];

    public function __construct(
        private readonly InboundMessageService $inbound,
        private readonly EvolutionGoService $service,
    ) {}

    public function process(array $channel, array $payload): void
    {
        $event = (string) ($payload['event'] ?? '');
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];

        // Último evento recebido: a sanitização diária usa isto para achar instâncias
        // "zumbis" (aparecem conectadas, mas pararam de mandar eventos). Gravado no
        // máximo a cada 10 minutos para não pesar no banco.
        $last = $channel['config']['last_event_at'] ?? null;
        if (! $last || now()->diffInMinutes(\Illuminate\Support\Carbon::parse($last), true) >= 10) {
            $channel = $this->service->mergeConfig($channel, ['last_event_at' => now()->toIso8601String()]);
        }

        switch ($event) {
            case 'Message':
                $this->message($channel, $data);
                break;
            case 'Receipt':
                $this->receipt($data);
                break;
            case 'Connected':
            case 'PairSuccess':
                $this->connected($channel, $data);
                break;
            case 'QRCode':
                $this->service->mergeConfig($channel, [
                    'qr_code' => $data['qrcode'] ?? null,
                    'qr_count' => $data['count'] ?? null,
                    'qr_max_count' => $data['maxCount'] ?? null,
                    'qr_updated_at' => now()->toIso8601String(),
                    'connection_state' => 'qr',
                ], 'pending');
                break;
            case 'QRTimeout':
                $this->service->mergeConfig($channel, ['qr_code' => null, 'connection_state' => 'qr_timeout'], 'inactive');
                break;
            case 'LoggedOut':
                $this->service->mergeConfig($channel, [
                    'connection_state' => 'logged_out', 'qr_code' => null,
                    'disconnect_reason' => $data['reason'] ?? 'Sessão encerrada no celular',
                    'disconnected_at' => now()->toIso8601String(),
                ], 'inactive');
                break;
            case 'Disconnected':
                $this->service->mergeConfig($channel, ['connection_state' => 'reconnecting', 'disconnected_at' => now()->toIso8601String()]);
                break;
            case 'ConnectFailure':
            case 'TemporaryBan':
                $this->service->mergeConfig($channel, [
                    'connection_state' => $event === 'TemporaryBan' ? 'banned' : 'failed',
                    'disconnect_reason' => trim(($data['reason'] ?? $data['Reason'] ?? '').' '.(isset($data['expire']) ? '(até '.$data['expire'].')' : '')),
                    'disconnected_at' => now()->toIso8601String(),
                ], 'error');
                break;
            case 'CallRinging':
            case 'CallConnected':
            case 'CallMedia':
            case 'CallEnded':
                // Chamadas de voz e vídeo pelo navegador (API WhatsApp BOB 2.4+)
                if (($channel['type'] ?? '') === \App\Services\WhatsappBob\WhatsappBobService::TYPE) {
                    app(\App\Services\Calls\CallService::class)->onEvent($channel, $event, $data);
                }
                break;
            default:
                // PushName, Picture, Presence, HistorySync etc. não alteram o atendimento
                break;
        }
    }

    // ------------------------------------------------------------- mensagens

    private function message(array $channel, array $data): void
    {
        $info = $data['Info'] ?? [];
        $msg = $data['Message'] ?? [];
        $id = (string) ($info['ID'] ?? '');
        if ($id === '' || ! is_array($msg)) {
            return;
        }
        if (! empty($msg['reactionMessage']) && empty($info['IsFromMe'])) {
            $r = $msg['reactionMessage'];
            app(\App\Services\Channels\InboundMessageService::class)->applyReactions([(string) ($r['key']['ID'] ?? $r['key']['id'] ?? '') => (string) ($r['text'] ?? '')]);

            return;
        }
        $proto = $msg['protocolMessage'] ?? null;
        if (is_array($proto) && empty($info['IsFromMe']) && in_array($proto['type'] ?? null, [0, 'REVOKE'], true) && ($ref = (string) ($proto['key']['ID'] ?? $proto['key']['id'] ?? '')) !== '') {
            // cliente apagou a mensagem para todos
            \Illuminate\Support\Facades\DB::table('messages')->where('external_message_id', $ref)->where('is_from_contact', true)->whereNull('deleted_at')
                ->update(['deleted_at' => now()->utc()->format('Y-m-d H:i:s.u')]);

            return;
        }
        if (! empty($msg['protocolMessage']) || ! empty($msg['reactionMessage']) || (! empty($msg['senderKeyDistributionMessage']) && count($msg) === 1)) {
            return; // apagadas, reações e chaves de criptografia não viram mensagem
        }

        $jid = $this->chatJid($info);
        $lid = $this->chatLid($info);
        if (! $jid && ! $lid) {
            return; // grupo, status ou canal
        }
        $phone = $jid ? explode('@', explode(':', $jid)[0])[0] : '';
        $fromMe = (bool) ($info['IsFromMe'] ?? false);

        [$text, $mediaType, $mediaNode] = $this->content($msg);
        $mediaUrl = null;
        if ($mediaNode !== null) {
            $mediaUrl = $this->storeMedia($channel, $msg, $mediaNode, $id);
        }
        if ($text === '' && $mediaType === null) {
            return; // tipo sem conteúdo útil (ex.: atualização de enquete)
        }

        $this->inbound->handle(new InboundMessage(
            channel: $channel,
            externalId: $id,
            // Sem o número (o WhatsApp mandou só o identificador oculto, LID): o contato é criado e
            // reconhecido pelo LID, e a resposta sai para o LID. Antes a mensagem era descartada.
            from: $phone !== '' ? $phone : (string) $lid,
            text: $text,
            contactName: $fromMe ? null : (($info['PushName'] ?? '') ?: null),
            mediaUrl: $mediaUrl,
            mediaType: $mediaType,
            fromMe: $fromMe,
            contactMetadata: array_filter([
                'whatsapp_jid' => $phone !== '' ? $phone.'@s.whatsapp.net' : null,
                'whatsapp_lid' => $lid,
            ]) + ['evolution_go_instance' => $channel['config']['instance_name'] ?? null],
            identityKey: $phone !== '' ? null : 'whatsapp_lid',
            payload: ($ad = AdReferral::fromWhatsmeow($msg)) ? ['referral' => $ad] : [],
        ));
    }

    /** JID do contato (só conversas individuais). */
    private function chatJid(array $info): ?string
    {
        $chat = (string) ($info['Chat'] ?? '');
        if ($chat === '' || str_ends_with($chat, '@g.us') || str_ends_with($chat, '@broadcast') || str_ends_with($chat, '@newsletter') || ! empty($info['IsGroup'])) {
            return null;
        }
        if (str_ends_with($chat, '@s.whatsapp.net')) {
            return $chat;
        }
        // Endereçamento por LID: o número vem no campo alternativo (ChatPN é preenchido pela BOB 2.5+)
        foreach (['ChatPN', 'SenderAlt', 'RecipientAlt', 'ChatAlt'] as $alt) {
            $v = (string) ($info[$alt] ?? '');
            if (str_ends_with($v, '@s.whatsapp.net')) {
                return $v;
            }
        }
        if (empty($info['IsFromMe'])) {
            $sender = (string) ($info['Sender'] ?? '');
            if (str_ends_with($sender, '@s.whatsapp.net')) {
                return $sender;
            }
        }

        return null;
    }

    /** Identificador oculto (LID) da conversa individual, quando o WhatsApp endereça por ele. */
    private function chatLid(array $info): ?string
    {
        $chat = (string) ($info['Chat'] ?? '');
        if (! empty($info['IsGroup'])) {
            return null;
        }
        foreach ([$chat, (string) ($info['SenderAlt'] ?? ''), (string) ($info['RecipientAlt'] ?? '')] as $v) {
            if (str_ends_with($v, '@lid')) {
                $user = explode(':', explode('@', $v)[0])[0];
                if ($user !== '' && ctype_digit($user)) {
                    return $user;
                }
            }
        }

        return null;
    }

    /**
     * @return array{0: string, 1: ?string, 2: ?string} [texto, tipo de mídia, chave do nó de mídia]
     */
    private function content(array $m): array
    {
        if (isset($m['ephemeralMessage']['message'])) {
            return $this->content($m['ephemeralMessage']['message'] + array_intersect_key($m, ['base64' => 1, 'mediaUrl' => 1, 'mimetype' => 1]));
        }
        if (isset($m['viewOnceMessage']['message'])) {
            return $this->content($m['viewOnceMessage']['message'] + array_intersect_key($m, ['base64' => 1, 'mediaUrl' => 1, 'mimetype' => 1]));
        }
        if (isset($m['conversation'])) {
            return [(string) $m['conversation'], null, null];
        }
        if (isset($m['extendedTextMessage'])) {
            return [(string) ($m['extendedTextMessage']['text'] ?? ''), null, null];
        }
        foreach ([
            'imageMessage' => 'image', 'videoMessage' => 'video', 'audioMessage' => 'audio',
            'documentMessage' => 'document', 'documentWithCaptionMessage' => 'document', 'stickerMessage' => 'sticker',
        ] as $node => $type) {
            if (isset($m[$node])) {
                $n = $node === 'documentWithCaptionMessage' ? ($m[$node]['message']['documentMessage'] ?? []) : $m[$node];
                $caption = (string) ($n['caption'] ?? '');

                return [$caption, $type, $node];
            }
        }
        if (isset($m['locationMessage'])) {
            $l = $m['locationMessage'];
            $lat = $l['degreesLatitude'] ?? null;
            $lng = $l['degreesLongitude'] ?? null;
            $label = trim(($l['name'] ?? '').' '.($l['address'] ?? ''));

            return [trim('📍 '.($label !== '' ? $label."\n" : '').($lat !== null ? "https://maps.google.com/?q={$lat},{$lng}" : '')), 'location', null];
        }
        if (isset($m['contactMessage'])) {
            return ['👤 '.($m['contactMessage']['displayName'] ?? 'Contato')."\n".($m['contactMessage']['vcard'] ?? ''), 'contact', null];
        }
        if (isset($m['contactsArrayMessage'])) {
            $names = array_map(fn ($c) => $c['displayName'] ?? '', $m['contactsArrayMessage']['contacts'] ?? []);

            return ['👥 '.implode(', ', array_filter($names)), 'contact', null];
        }
        foreach (['buttonsResponseMessage' => 'selectedDisplayText', 'listResponseMessage' => 'title', 'templateButtonReplyMessage' => 'selectedDisplayText'] as $node => $field) {
            if (isset($m[$node])) {
                return [(string) ($m[$node][$field] ?? ''), null, null];
            }
        }
        if (isset($m['pollCreationMessage']) || isset($m['pollCreationMessageV3'])) {
            $p = $m['pollCreationMessage'] ?? $m['pollCreationMessageV3'];

            return ['📊 '.($p['name'] ?? 'Enquete'), null, null];
        }

        return ['', null, null];
    }

    /** Salva a mídia que veio no webhook (base64) ou baixa da URL do MinIO. */
    private function storeMedia(array $channel, array $msg, string $node, string $id): ?string
    {
        $n = $node === 'documentWithCaptionMessage' ? ($msg[$node]['message']['documentMessage'] ?? []) : ($msg[$node] ?? []);
        $mime = (string) ($msg['mimetype'] ?? $n['mimetype'] ?? '');
        $filename = $n['fileName'] ?? null;
        $contents = null;

        if (! empty($msg['base64'])) {
            $contents = base64_decode((string) $msg['base64'], true) ?: null;
        } elseif (! empty($msg['mediaUrl'])) {
            try {
                $res = \Illuminate\Support\Facades\Http::timeout(60)->get($msg['mediaUrl']);
                $contents = $res->successful() ? $res->body() : null;
            } catch (\Throwable $e) {
                Log::info('Não foi possível baixar a mídia da Evolution Go', ['id' => $id, 'error' => $e->getMessage()]);
            }
        }
        if ($contents === null) {
            return null;
        }
        [, $url] = MediaStorage::put('ticket-media', (string) $channel['tenant_id'], $contents, $mime, $filename);

        return $url;
    }

    // ------------------------------------------------------------- recibos e conexão

    private function receipt(array $data): void
    {
        $ids = array_values(array_filter((array) ($data['MessageIDs'] ?? [])));
        if (! $ids || ! empty($data['IsGroup'])) {
            return;
        }
        $type = (string) ($data['Type'] ?? '');
        $status = match ($type) {
            '', 'delivered' => 'delivered',
            'read', 'read-self', 'played', 'played-self' => 'read',
            default => null,
        };
        if (! $status) {
            return;
        }
        $db = Store::system();
        foreach ($db->all('messages', ['external_message_id' => $ids, 'is_from_contact' => false], [], null, 'id,status') as $m) {
            if ((self::STATUS_RANK[$m['status'] ?? 'sent'] ?? 1) < self::STATUS_RANK[$status]) {
                $db->update('messages', $m['id'], ['status' => $status]);
            }
        }
        BroadcastService::receipts(array_fill_keys(array_map('strval', $ids), $status));
    }

    private function connected(array $channel, array $data): void
    {
        $jid = (string) ($data['jid'] ?? $data['ID'] ?? '');
        $phone = $jid !== '' ? explode('@', explode(':', $jid)[0])[0] : ($channel['config']['phone'] ?? null);
        $this->service->mergeConfig($channel, [
            'connection_state' => 'open',
            'phone' => $phone,
            'profile_name' => ($data['pushName'] ?? null) ?: ($channel['config']['profile_name'] ?? null),
            'qr_code' => null,
            'disconnect_reason' => null,
            'connected_at' => now()->toIso8601String(),
        ], 'active');
    }
}
