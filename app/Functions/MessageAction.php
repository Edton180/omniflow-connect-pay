<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\MessageActions;
use App\Services\Privacy\PrivacyService;
use Illuminate\Http\Request;
use Throwable;

/**
 * message-action: ações sobre uma mensagem da conversa, no canal de origem.
 *  {action: capabilities, ticketId}              → o que o canal do ticket permite
 *  {action: react, messageId, emoji}             → reage (emoji vazio remove)
 *  {action: delete, messageId}                   → apaga para todos (só mensagens do atendente)
 *  {action: delete_local, messageId}             → apaga para mim: some só do OmniFlow (qualquer mensagem)
 *  {action: edit, messageId, text}               → edita o texto (só mensagens do atendente)
 *  {action: delete_conversation, ticketId}       → apaga o atendimento inteiro do OmniFlow (só administradores)
 * Webchat e conversas sem canal externo fazem a ação só no OmniFlow.
 */
class MessageAction extends ServerFunction
{
    private const LOCAL_TYPES = ['webchat'];

    public function __construct(private readonly ChannelManager $channels) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $db = Store::system();
        $action = (string) $request->input('action');
        if ($action === 'capabilities') {
            $ticket = $db->find('tickets', (string) $request->input('ticketId'));
            if (! $ticket || ! $viewer->canAccessTenant($ticket['tenant_id'])) {
                $this->fail('Ticket não encontrado.', 404);
            }

            return ['success' => true] + $this->capabilities($ticket);
        }
        if ($action === 'delete_conversation') {
            // Libera espaço: apaga só no OmniFlow (mensagens, arquivos e registros ligados), em qualquer canal
            $ticket = $db->find('tickets', (string) $request->input('ticketId'));
            if (! $ticket || ! $viewer->canAccessTenant($ticket['tenant_id'])) {
                $this->fail('Ticket não encontrado.', 404);
            }
            if (! $viewer->isAdminOf($ticket['tenant_id']) && ! $viewer->isPartnerAdminOf($ticket['tenant_id'])) {
                $this->fail('Só administradores podem apagar conversas.', 403);
            }

            return ['success' => true] + app(PrivacyService::class)->deleteConversation($ticket, $viewer->id);
        }
        if (! in_array($action, ['react', 'delete', 'delete_local', 'edit'], true)) {
            $this->fail('Ação inválida.');
        }

        $message = $db->find('messages', (string) $request->input('messageId'));
        $ticket = $message ? $db->find('tickets', $message['ticket_id']) : null;
        if (! $ticket || ! $viewer->canAccessTenant($ticket['tenant_id'])) {
            $this->fail('Mensagem não encontrada.', 404);
        }
        if (! empty($message['deleted_at'])) {
            $this->fail('Esta mensagem já foi apagada.');
        }
        $mine = empty($message['is_from_contact']);
        if ($action === 'delete_local') {
            // "Apagar para mim": nada é enviado ao canal; o cliente continua vendo a mensagem
            $payload = is_array($message['payload'] ?? null) ? $message['payload'] : (json_decode((string) ($message['payload'] ?? ''), true) ?: []);
            $db->update('messages', $message['id'], [
                'deleted_at' => now()->utc()->format('Y-m-d H:i:s.u'),
                'payload' => array_merge($payload, ['deleted_scope' => 'me', 'deleted_by' => $viewer->id]),
            ]);

            return ['success' => true, 'message' => $db->find('messages', $message['id'])];
        }
        if (in_array($action, ['delete', 'edit'], true) && ! $mine) {
            $this->fail('Só é possível apagar ou editar mensagens enviadas pelo atendimento.');
        }
        $text = trim((string) $request->input('text'));
        if ($action === 'edit' && ($text === '' || ! empty($message['media_url']))) {
            $this->fail($text === '' ? 'Informe o novo texto.' : 'Mensagens com mídia não podem ser editadas.');
        }
        $emoji = trim((string) $request->input('emoji'));

        $caps = $this->capabilities($ticket);
        $local = $caps['local'];
        if (! $local && ! $caps[$action]) {
            $this->fail('O canal '.$caps['channel_label'].' não permite esta ação pela API.');
        }
        if (! $local && empty($message['is_private'])) {
            if (empty($message['external_message_id'])) {
                $this->fail('A mensagem ainda não tem identificação no canal (não foi entregue).');
            }
            $channel = $this->channels->channelFor($ticket);
            $contact = $db->find('contacts', $ticket['contact_id']);
            $driver = $this->channels->driver($channel['type']);
            try {
                match ($action) {
                    'react' => $driver->sendReaction($channel, $contact, $message['external_message_id'], $emoji, $mine),
                    'delete' => $driver->deleteMessage($channel, $contact, $message['external_message_id']),
                    'edit' => $driver->editMessage($channel, $contact, $message['external_message_id'], $text),
                };
            } catch (Throwable $e) {
                $this->fail('O canal recusou: '.mb_substr($e->getMessage(), 0, 300));
            }
        }

        $payload = is_array($message['payload'] ?? null) ? $message['payload'] : (json_decode((string) ($message['payload'] ?? ''), true) ?: []);
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $update = match ($action) {
            'react' => ['payload' => array_merge($payload, ['agent_reaction' => $emoji ?: null])],
            'delete' => ['deleted_at' => $now, 'payload' => array_merge($payload, ['deleted_scope' => 'all', 'deleted_by' => $viewer->id])],
            'edit' => ['content' => $text, 'payload' => array_merge($payload, ['edited_at' => $now, 'original_content' => $payload['original_content'] ?? $message['content']])],
        };
        $db->update('messages', $message['id'], $update);

        return ['success' => true, 'message' => $db->find('messages', $message['id'])];
    }

    /** @return array{local: bool, react: bool, delete: bool, edit: bool, read: bool, channel_type: ?string, channel_label: string} */
    private function capabilities(array $ticket): array
    {
        $channel = $this->channels->channelFor($ticket);
        $type = $channel['type'] ?? null;
        $out = ['local' => false, 'react' => false, 'delete' => false, 'edit' => false, 'read' => false, 'channel_type' => $type, 'channel_label' => $type ?: 'interno'];
        if (! $channel || in_array($type, self::LOCAL_TYPES, true)) {
            return ['local' => true, 'react' => true, 'delete' => true, 'edit' => true] + $out;
        }
        if (ChannelManager::supports($type)) {
            $driver = $this->channels->driver($type);
            if ($driver instanceof MessageActions) {
                foreach (['react', 'delete', 'edit', 'read'] as $a) {
                    $out[$a] = $driver->canPerform($a, $channel);
                }
            }
        }

        return $out;
    }
}
