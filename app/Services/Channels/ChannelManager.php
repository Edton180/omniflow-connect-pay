<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use App\Jobs\SendChannelMessage;
use App\Services\EvolutionGo\EvolutionGoService;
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
        'evolution' => Drivers\EvolutionApiDriver::class,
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
    public static function queue(string $messageId): void
    {
        $job = new SendChannelMessage($messageId);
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
        $ticket = $db->find('tickets', $message['ticket_id']);
        $channel = $ticket ? $this->channelFor($ticket) : null;
        $contact = $ticket ? $db->find('contacts', $ticket['contact_id']) : null;
        if (! $ticket || ! $channel || ! $contact || ! self::supports($channel['type'])) {
            $db->update('messages', $messageId, ['status' => 'failed']);
            Log::warning('Mensagem sem canal de envio', ['message_id' => $messageId]);

            return;
        }

        try {
            $driver = $this->driver($channel['type']);
            $externalId = ! empty($message['media_url'])
                ? $driver->sendMedia($channel, $contact, $message['media_url'], self::mediaKind($message['media_type'] ?? null), self::caption($message), self::filename($message))
                : $driver->sendText($channel, $contact, (string) $message['content']);
            $db->update('messages', $messageId, [
                'status' => 'sent',
                'external_message_id' => $externalId,
                'external_channel' => $channel['type'],
            ]);
        } catch (Throwable $e) {
            $db->update('messages', $messageId, ['status' => 'failed', 'error_message' => mb_substr($e->getMessage(), 0, 500)]);
            Log::warning('Falha ao enviar mensagem pelo canal', [
                'message_id' => $messageId, 'channel_id' => $channel['id'], 'error' => $e->getMessage(),
            ]);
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
        foreach (['image', 'video', 'audio'] as $kind) {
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
