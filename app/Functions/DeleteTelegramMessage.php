<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\Drivers\TelegramDriver;
use Illuminate\Http\Request;

/** Apaga a mensagem no Telegram e marca como apagada na conversa. */
class DeleteTelegramMessage extends ServerFunction
{
    public function __construct(private readonly ChannelManager $channels, private readonly TelegramDriver $telegram) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $db = Store::system();
        $message = $db->find('messages', (string) $request->input('messageId'));
        $ticket = $message ? $db->find('tickets', $message['ticket_id']) : null;
        if (! $ticket || ! $viewer->canAccessTenant($ticket['tenant_id'])) {
            $this->fail('Mensagem não encontrada.', 404);
        }
        $channel = $this->channels->channelFor($ticket);
        if (! $channel || $channel['type'] !== 'telegram') {
            $this->fail('Esta conversa não é do Telegram.');
        }
        $external = (string) ($message['external_message_id'] ?? '');
        if ($external === '' && $request->filled('telegramMessageId')) {
            $external = $request->input('chatId').':'.$request->input('telegramMessageId');
        } elseif ($external === '' && ! empty($message['telegram_message_id'])) {
            $external = $request->input('chatId').':'.$message['telegram_message_id'];
        }
        if (! str_contains($external, ':')) {
            $this->fail('Mensagem sem identificação no Telegram (não foi enviada pelo bot).');
        }
        [$chatId, $msgId] = explode(':', $external, 2);
        try {
            $this->telegram->deleteMessage($channel, $chatId, $msgId);
        } catch (ChannelException $e) {
            $this->fail($e->getMessage());
        }
        $db->update('messages', $message['id'], ['deleted_at' => now()->utc()->format('Y-m-d H:i:s.u')]);

        return ['success' => true];
    }
}
