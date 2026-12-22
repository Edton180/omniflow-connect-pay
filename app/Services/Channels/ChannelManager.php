<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use App\Jobs\SendChannelMessage;
use App\Services\EvolutionGo\EvolutionGoService;
use App\Support\StickerMaker;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Ponto único de envio: escolhe o driver pelo tipo do canal, envia a mensagem
 * gravada na conversa e atualiza o status (enviada / falhou).
 *
 * Fluxo: a tela (ou o robô) grava a mensagem com status "sending"; a regra
 * automática de mensagens (Hooks) agenda SendChannelMessage, que chama deliver().
 */
class ChannelManager
{
    /** Tipo do canal → classe do driver. */
    private const DRIVERS = [
        'evolution_go' => EvolutionGoService::class,
        'whatsapp_bob' => \App\Services\WhatsappBob\WhatsappBobService::class,
        'whatsapp' => Drivers\WabaDriver::class,
        'waba' => Drivers\WabaDriver::class,
        'zapi' => Drivers\ZApiDriver::class,
        'twilio' => Drivers\TwilioDriver::class,
        'twilio_sms' => Drivers\TwilioDriver::class,
        'telegram' => Drivers\TelegramDriver::class,
        'facebook' => Drivers\MetaMessengerDriver::class,
        'instagram' => Drivers\MetaMessengerDriver::class,
        'email' => Drivers\EmailDriver::class,
        'webchat' => Drivers\WebchatDriver::class,
    ];

    /** Tipos com envio pelo servidor. */
    public static function types(): array
    {
        return array_keys(self::DRIVERS);
    }

    public static function supports(?string $type): bool
    {
        return isset(self::DRIVERS[(string) $type]);
    }

    public function driver(string $type): ChannelDriver
    {
        $class = self::DRIVERS[$type] ?? null;
        if (! $class) {
            throw new ChannelException("Canal do tipo {$type} não tem envio pelo servidor.");
        }

        return app($class);
    }

    /** Agenda o envio de uma mensagem já gravada (status "sending"). */
    public static function queue(string $messageId, int $delaySeconds = 0): void
    {
        $job = new SendChannelMessage($messageId);
        if ($delaySeconds > 0) {
            $job->delay($delaySeconds);
        }
        if (config('queue.default') === 'sync') {
            // Sem fila: numa requisição envia depois de responder; em comandos/rotinas, na hora
            app()->runningInConsole() ? dispatch($job) : dispatch($job)->afterResponse();
        } else {
            dispatch($job->onQueue(config('evolution-go.queue')));
        }
    }

    /** Grava e agenda uma resposta automática (menu, saudação, fora do horário). */
    public function reply(array $ticket, string $text): void
    {
        if (trim($text) === '') {
            return;
        }
        Store::system()->insert('messages', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $ticket['contact_id'] ?? null,
            'content' => $text,
            'is_from_contact' => false,
            'status' => 'sending',
        ]);
    }

    /** Envia a mensagem pelo canal do ticket e atualiza o status. */
    public function deliver(string $messageId): void
    {
        $db = Store::system();
        $message = $db->find('messages', $messageId);
        if (! $message || ($message['status'] ?? null) !== 'sending' || ! empty($message['is_private']) || ! empty($message['is_from_contact'])) {
            return;
        }
        // Tempo de segurança: ainda esperando (a contagem pode ter sido reiniciada pelo agrupamento)
        if (($wait = SendDelay::remaining($message)) > 0) {
            self::queue($messageId, $wait);

            return;
        }
        $grouped = SendDelay::group($message);
        if ($grouped === null) {
            return;
        }
        $message['content'] = $grouped['text'];
        $ticket = $db->find('tickets', $message['ticket_id']);
        $channel = $ticket ? $this->channelFor($ticket) : null;
        $contact = $ticket ? $db->find('contacts', $ticket['contact_id']) : null;
        if (! $ticket || ! $channel || ! $contact || ! self::supports($channel['type'])) {
            foreach ([$messageId, ...$grouped['ids']] as $id) {
                $db->update('messages', $id, ['status' => 'failed']);
            }
            Log::warning('Mensagem sem canal de envio', ['message_id' => $messageId]);

            return;
        }

        $payload = is_array($message['payload'] ?? null) ? $message['payload'] : (json_decode((string) ($message['payload'] ?? ''), true) ?: []);
        $rich = is_array($payload['rich'] ?? null) ? $payload['rich'] : null;

        try {
            $driver = $this->driver($channel['type']);
            $options = $this->windowOptions($channel, $ticket, $contact, $rich);
            if (! empty($payload['reply_to_message_id'])) {
                $quoted = $db->find('messages', (string) $payload['reply_to_message_id']);
                if (! empty($quoted['external_message_id'])) {
                    $options['reply_to'] = $quoted['external_message_id'];
                }
            }
            $kind = self::mediaKind($message['media_type'] ?? null);
            $mediaUrl = (string) ($message['media_url'] ?? '');
            if ($mediaUrl !== '' && $kind === 'sticker') {
                // Figurinha: WebP 512x512, o formato que o WhatsApp aceita em todas as APIs
                $mediaUrl = StickerMaker::prepare($mediaUrl);
            }
            $externalId = match (true) {
                $rich !== null && method_exists($driver, 'sendRich') => $driver->sendRich($channel, $contact, $rich + ['message' => (string) $message['content']]),
                $mediaUrl !== '' => $driver->sendMedia($channel, $contact, $mediaUrl, $kind, $kind === 'sticker' ? null : self::caption($message), self::filename($message)),
                default => $driver->sendText($channel, $contact, (string) $message['content'], $options),
            };
            $db->update('messages', $messageId, [
                'status' => 'sent',
                'external_message_id' => $externalId,
                'external_channel' => $channel['type'],
            ]);
            foreach ($grouped['ids'] as $id) {
                $db->update('messages', $id, ['status' => 'sent', 'external_channel' => $channel['type']]);
            }
            $this->markLastInboundRead($driver, $channel, $contact, $ticket);
        } catch (Throwable $e) {
            foreach ([$messageId, ...$grouped['ids']] as $id) {
                $db->update('messages', $id, ['status' => 'failed', 'error_message' => mb_substr($e->getMessage(), 0, 500)]);
            }
            Log::warning('Falha ao enviar mensagem pelo canal', [
                'message_id' => $messageId, 'channel_id' => $channel['id'], 'error' => $e->getMessage(),
            ]);
        }
    }

    /** Hora da última mensagem do cliente nesta conversa (base das janelas de atendimento da Meta). */
    public function lastInboundAt(array $ticket): ?\Carbon\CarbonImmutable
    {
        $at = \Illuminate\Support\Facades\DB::table('messages')
            ->where('is_from_contact', true)
            ->where(fn ($q) => $q->where('ticket_id', $ticket['id'])->orWhere('contact_id', $ticket['contact_id'] ?? '-'))
            ->max('created_at');

        return $at ? \Carbon\CarbonImmutable::parse($at, 'UTC') : null;
    }

    /**
     * Regras de janela das APIs oficiais da Meta:
     * WhatsApp Cloud: texto livre só até 24 h após a última mensagem do cliente; depois, só template.
     * Messenger/Instagram: até 24 h livre; de 24 h a 7 dias com a tag HUMAN_AGENT; depois, bloqueado.
     */
    public function windowOptions(array $channel, array $ticket, array $contact, ?array $rich): array
    {
        $type = $channel['type'];
        $isTemplate = ($rich['type'] ?? null) === 'template';
        if (! in_array($type, ['whatsapp', 'waba', 'facebook', 'instagram'], true) || $isTemplate) {
            return [];
        }
        $last = $this->lastInboundAt($ticket);
        $hours = $last ? $last->diffInMinutes(now(), true) / 60 : INF;
        if ($hours <= 24) {
            return [];
        }
        if ($type === 'whatsapp' || $type === 'waba') {
            throw new ChannelException('A janela de 24 horas do WhatsApp oficial fechou (última mensagem do cliente há mais de 24 h). Envie um template aprovado para retomar a conversa.');
        }
        if ($hours <= 24 * 7) {
            return ['tag' => 'HUMAN_AGENT'];
        }
        throw new ChannelException('A Meta só permite responder no Messenger/Instagram até 7 dias após a última mensagem do cliente.');
    }

    /** Marca como lida a última mensagem do cliente (tique azul) quando o canal permite. Nunca bloqueia o envio. */
    private function markLastInboundRead(ChannelDriver $driver, array $channel, array $contact, array $ticket): void
    {
        if (! $driver instanceof MessageActions || ! $driver->canPerform('read', $channel)) {
            return;
        }
        try {
            $ext = \Illuminate\Support\Facades\DB::table('messages')->where('ticket_id', $ticket['id'])
                ->where('is_from_contact', true)->whereNotNull('external_message_id')
                ->orderByDesc('created_at')->value('external_message_id');
            if ($ext) {
                $driver->markRead($channel, $contact, (string) $ext);
            }
        } catch (Throwable $e) {
            Log::info('Não foi possível marcar como lida', ['channel_id' => $channel['id'], 'error' => $e->getMessage()]);
        }
    }

    /** Canal exato do ticket; tickets antigos (sem channel_id) usam o canal ativo do mesmo tipo. */
    public function channelFor(array $ticket): ?array
    {
        $db = Store::system();
        if (! empty($ticket['channel_id'])) {
            return $db->find('channels', $ticket['channel_id']);
        }

        return $db->first('channels', [
            'tenant_id' => $ticket['tenant_id'],
            'type' => $ticket['channel'] ?? '',
            'status' => 'active',
        ], ['is_default' => 'desc', 'created_at' => 'asc']);
    }

    /** "image/png" ou "image" → image | video | audio | document */
    public static function mediaKind(?string $type): string
    {
        $t = strtolower((string) $type);
        foreach (['sticker', 'image', 'video', 'audio'] as $kind) {
            if (str_starts_with($t, $kind)) {
                return $kind;
            }
        }

        return 'document';
    }

    private static function caption(array $message): ?string
    {
        $content = trim((string) ($message['content'] ?? ''));

        return in_array($content, ['', '[Mídia]', '[Mídia enviada]'], true) ? null : $content;
    }

    private static function filename(array $message): ?string
    {
        $path = parse_url((string) $message['media_url'], PHP_URL_PATH);

        return $path ? basename($path) : null;
    }
}
