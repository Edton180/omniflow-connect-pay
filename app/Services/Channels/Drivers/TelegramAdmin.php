<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;

/**
 * Gestão pela Bot API do Telegram: dados e foto do cliente, perfil do bot
 * (nome, descrições e comandos), fixar mensagens e grupos onde o bot está.
 */
trait TelegramAdmin
{
    public function adminActions(array $channel): array
    {
        return ['contact_info', 'contact_photo', 'pin_message', 'profile', 'profile_update', 'bot_commands', 'group_info', 'group_invite', 'group_leave', 'group_participants'];
    }

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array
    {
        $chat = function () use ($args, $contact): string {
            $id = (string) ($args['group_id'] ?? ($contact ? $this->chatId($contact) : ''));
            if ($id === '') {
                throw new ChannelException('Informe a conversa.');
            }

            return $id;
        };

        switch ($action) {
            case 'contact_info':
                $c = $this->api($channel, 'getChat', ['chat_id' => $chat()], 15);

                return ['name' => trim(($c['first_name'] ?? $c['title'] ?? '').' '.($c['last_name'] ?? '')) ?: null, 'username' => $c['username'] ?? null, 'status' => $c['bio'] ?? $c['description'] ?? null, 'business' => null];
            case 'contact_photo':
                $photos = $this->api($channel, 'getUserProfilePhotos', ['user_id' => (int) $chat(), 'limit' => 1], 15);
                $sizes = $photos['photos'][0] ?? [];
                $fileId = $sizes ? end($sizes)['file_id'] ?? null : null;

                return ['url' => $fileId ? $this->download($channel, $fileId, 'perfil.jpg') : null];
            case 'pin_message':
                $mid = (int) self::messagePart((string) ($args['message_id'] ?? ''));
                $this->api($channel, ! empty($args['unpin']) ? 'unpinChatMessage' : 'pinChatMessage', ['chat_id' => $chat(), 'message_id' => $mid, 'disable_notification' => true]);

                return ['ok' => true];
            case 'profile':
                $me = $this->api($channel, 'getMe', [], 15);
                $desc = $this->api($channel, 'getMyDescription', [], 15);
                $short = $this->api($channel, 'getMyShortDescription', [], 15);
                $cmds = $this->api($channel, 'getMyCommands', [], 15);

                return [
                    'name' => $me['first_name'] ?? null, 'username' => $me['username'] ?? null, 'phone' => null, 'photo' => null, 'business' => null,
                    'description' => $desc['description'] ?? null, 'status' => $short['short_description'] ?? null,
                    'commands' => array_values(array_map(fn ($c) => ['command' => $c['command'], 'description' => $c['description']], (array) $cmds)),
                ];
            case 'profile_update':
                if (! empty($args['name'])) {
                    $this->api($channel, 'setMyName', ['name' => mb_substr((string) $args['name'], 0, 64)]);
                }
                if (isset($args['description'])) {
                    $this->api($channel, 'setMyDescription', ['description' => mb_substr((string) $args['description'], 0, 512)]);
                }
                if (isset($args['status'])) {
                    $this->api($channel, 'setMyShortDescription', ['short_description' => mb_substr((string) $args['status'], 0, 120)]);
                }

                return ['ok' => true];
            case 'bot_commands':
                $list = array_values(array_slice(array_filter(array_map(fn ($c) => ['command' => strtolower(ltrim((string) ($c['command'] ?? ''), '/')), 'description' => (string) ($c['description'] ?? '')], (array) ($args['commands'] ?? [])), fn ($c) => $c['command'] !== '' && $c['description'] !== ''), 0, 100));
                $this->api($channel, $list ? 'setMyCommands' : 'deleteMyCommands', $list ? ['commands' => $list] : []);

                return ['ok' => true];
            case 'group_info':
                $g = $this->api($channel, 'getChat', ['chat_id' => $chat()], 15);
                $admins = $this->api($channel, 'getChatAdministrators', ['chat_id' => $chat()], 15);

                return [
                    'id' => (string) ($g['id'] ?? $chat()), 'name' => $g['title'] ?? null, 'description' => $g['description'] ?? null, 'owner' => null,
                    'participants' => array_values(array_map(fn ($a) => ['phone' => (string) ($a['user']['username'] ?? $a['user']['id'] ?? ''), 'admin' => true], (array) $admins)),
                    'participants_count' => $this->api($channel, 'getChatMemberCount', ['chat_id' => $chat()], 15)['result'] ?? null,
                    'invite_link' => $g['invite_link'] ?? null,
                ];
            case 'group_invite':
                $link = $this->api($channel, 'exportChatInviteLink', ['chat_id' => $chat()])['result'] ?? null;

                return ['link' => is_string($link) ? $link : null];
            case 'group_leave':
                $this->api($channel, 'leaveChat', ['chat_id' => $chat()]);

                return ['ok' => true];
            case 'group_participants':
                $op = (string) ($args['op'] ?? '');
                foreach ((array) ($args['phones'] ?? []) as $userId) {
                    $uid = (int) $userId;
                    match ($op) {
                        'remove' => [$this->api($channel, 'banChatMember', ['chat_id' => $chat(), 'user_id' => $uid, 'revoke_messages' => false]), $this->api($channel, 'unbanChatMember', ['chat_id' => $chat(), 'user_id' => $uid, 'only_if_banned' => true])],
                        'promote', 'demote' => $this->api($channel, 'promoteChatMember', ['chat_id' => $chat(), 'user_id' => $uid] + array_fill_keys(['can_delete_messages', 'can_restrict_members', 'can_invite_users', 'can_pin_messages', 'can_manage_chat'], $op === 'promote')),
                        default => throw new ChannelException('No Telegram só é possível remover, promover ou rebaixar membros (use o ID do usuário).'),
                    };
                }

                return ['ok' => true];
        }

        throw new ChannelException('O Telegram não oferece esta função pela API.');
    }
}
