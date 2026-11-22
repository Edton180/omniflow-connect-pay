<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelAdmin;
use App\Services\Channels\ChannelManager;
use App\Support\Audit;
use Illuminate\Http\Request;
use Throwable;

/**
 * channel-manage: funções de gestão da API do canal (ver ChannelAdmin).
 *  {action: "capabilities", channelId? | ticketId?}  → ações que o canal oferece
 *  {action, channelId? | ticketId?, contactId?, args} → executa no canal
 * Com ticketId usa o canal e o contato da conversa.
 * Ações que mudam a conta (perfil, grupos, comandos...) exigem administrador da empresa.
 */
class ChannelManage extends ServerFunction
{
    /** Mudam a conta/canal inteiro: só administradores. */
    private const ADMIN_ONLY = [
        'profile_update', 'messenger_profile', 'bot_commands', 'conversational_automation', 'label_edit',
        'group_create', 'group_update', 'group_participants', 'group_leave', 'group_invite',
        'group_add', 'bulk_start', 'bulk_control',
        // Extrair contatos é tratamento de dados pessoais (LGPD): só administradores, e fica na auditoria
        'group_members', 'group_active', 'chat_contacts', 'number_filter',
        // O relatório das tarefas traz os números de cada item
        'bulk_list', 'bulk_job',
    ];

    /** Ações sobre o contato da conversa. */
    private const CONTACT_ACTIONS = [
        'contact_photo', 'contact_info', 'block', 'unblock', 'archive', 'unarchive', 'pin', 'unpin', 'mute', 'unmute',
        'mark_unread', 'clear_chat', 'delete_chat', 'label_add', 'label_remove', 'forward', 'pin_message',
    ];

    /** Ações que não alteram nada (não vão para a auditoria). */
    private const READ_ONLY = [
        'capabilities', 'check_number', 'contact_photo', 'contact_info', 'blocklist', 'labels', 'groups', 'group_info', 'profile',
        'invite_check', 'bulk_list', 'bulk_job',
    ];

    public function __construct(private readonly ChannelManager $channels) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $db = Store::system();
        $action = (string) $request->input('action');
        $args = (array) $request->input('args', []);

        $ticket = $request->filled('ticketId') ? $db->find('tickets', (string) $request->input('ticketId')) : null;
        if ($request->filled('ticketId') && (! $ticket || ! $viewer->canAccessTenant($ticket['tenant_id']))) {
            $this->fail('Conversa não encontrada.', 404);
        }
        $channel = $ticket ? $this->channels->channelFor($ticket) : ($request->filled('channelId') ? $db->find('channels', (string) $request->input('channelId')) : null);
        if (! $channel || ! $viewer->canAccessTenant($channel['tenant_id'])) {
            $this->fail('Canal não encontrado.', 404);
        }

        $driver = ChannelManager::supports($channel['type']) ? $this->channels->driver($channel['type']) : null;
        $available = $driver instanceof ChannelAdmin ? $driver->adminActions($channel) : [];
        if ($action === 'capabilities') {
            return ['success' => true, 'channel_type' => $channel['type'], 'actions' => $available, 'is_admin' => $viewer->isAdminOf($channel['tenant_id'])];
        }
        if (! in_array($action, $available, true)) {
            $this->fail('Este canal não oferece esta função pela API.');
        }
        if (in_array($action, self::ADMIN_ONLY, true)) {
            $this->requireAdmin($viewer, $channel['tenant_id']);
        }

        $contactId = (string) ($request->input('contactId') ?: ($ticket['contact_id'] ?? ''));
        $contact = $contactId !== '' ? $db->find('contacts', $contactId) : null;
        if ($contact && $contact['tenant_id'] !== $channel['tenant_id']) {
            $this->fail('Contato não encontrado.', 404);
        }
        if (in_array($action, self::CONTACT_ACTIONS, true) && ! $contact && empty($args['phone']) && empty($args['group_id'])) {
            $this->fail('Informe o contato.');
        }
        if (in_array($action, ['forward', 'pin_message'], true)) {
            $args['message_id'] = $this->externalMessageId($db, (string) ($args['message_id'] ?? ''), $ticket);
        }

        try {
            $result = $driver->admin($channel, $action, $args, $contact);
        } catch (Throwable $e) {
            $this->fail('O canal recusou: '.mb_substr($e->getMessage(), 0, 300));
        }

        $this->reflect($db, $action, $args, $contact, $result);
        if (! in_array($action, self::READ_ONLY, true)) {
            Audit::log('channel.'.$action, ['args' => array_diff_key($args, array_flip(['photo'])), 'contact_id' => $contact['id'] ?? null], 'channels', $channel['id'], $channel['tenant_id'], $viewer->id);
        }

        return ['success' => true, 'result' => $result];
    }

    /** O ID da mensagem no canal (a tela manda o ID do OmniFlow). */
    private function externalMessageId($db, string $id, ?array $ticket): string
    {
        $m = $id !== '' ? $db->find('messages', $id) : null;
        if (! $m || ($ticket && $m['ticket_id'] !== $ticket['id']) || empty($m['external_message_id'])) {
            $this->fail('Mensagem não encontrada no canal.');
        }

        return (string) $m['external_message_id'];
    }

    /** Guarda no OmniFlow o que o canal confirmou (foto, bloqueio, etiqueta). */
    private function reflect($db, string $action, array $args, ?array $contact, array $result): void
    {
        if (! $contact) {
            return;
        }
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        $update = [];
        if ($action === 'contact_photo' && ! empty($result['url'])) {
            $update = ['avatar_url' => $result['url'], 'profile_picture_url' => $result['url']];
        } elseif (in_array($action, ['block', 'unblock'], true)) {
            $update = ['metadata' => array_merge($meta, ['blocked' => $action === 'block', 'blocked_at' => $action === 'block' ? now()->utc()->toIso8601String() : null])];
        } elseif (in_array($action, ['label_add', 'label_remove'], true) && ! empty($args['label_name'])) {
            $tags = array_values(array_filter((array) ($contact['tags'] ?? [])));
            $name = (string) $args['label_name'];
            $tags = $action === 'label_add' ? array_values(array_unique([...$tags, $name])) : array_values(array_diff($tags, [$name]));
            $update = ['tags' => $tags];
        } elseif ($action === 'check_number') {
            $update = ['metadata' => array_merge($meta, ['whatsapp_exists' => (bool) ($result['exists'] ?? false), 'whatsapp_checked_at' => now()->utc()->toIso8601String()])];
        }
        if ($update) {
            $db->update('contacts', $contact['id'], $update);
        }
    }
}
