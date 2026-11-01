<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelException;

/**
 * Funções de gestão da Z-API (developer.z-api.io): contatos, conversas
 * (/modify-chat), etiquetas do WhatsApp Business, grupos e perfil.
 */
trait ZApiAdmin
{
    public function adminActions(array $channel): array
    {
        return [
            'check_number', 'contact_photo', 'contact_info', 'block', 'unblock',
            'archive', 'unarchive', 'pin', 'unpin', 'mute', 'unmute', 'mark_unread', 'clear_chat', 'delete_chat',
            'labels', 'label_add', 'label_remove',
            'groups', 'group_info', 'group_create', 'group_participants', 'group_update', 'group_invite', 'group_leave',
            'profile', 'profile_update', 'forward', 'pin_message',
        ];
    }

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array
    {
        $api = fn (int $t = 30) => $this->api($channel, $t);
        $phone = function () use ($args, $contact): string {
            if (! empty($args['group_id'])) {
                return (string) $args['group_id'];
            }
            if (! empty($args['phone'])) {
                return self::digits((string) $args['phone']);
            }
            if (! $contact) {
                throw new ChannelException('Informe o contato.');
            }

            return $this->to($contact);
        };
        $group = function () use ($args, $contact): string {
            $id = (string) ($args['group_id'] ?? '');
            if ($id === '' && $contact) {
                $id = $this->to($contact);
            }
            if ($id === '') {
                throw new ChannelException('Informe o grupo.');
            }

            return $id;
        };
        $phones = fn () => array_values(array_filter(array_map(fn ($p) => self::digits((string) $p), (array) ($args['phones'] ?? []))));
        $ok = ['ok' => true];

        switch ($action) {
            case 'check_number':
                $r = $this->call(fn () => $api(15)->get('/phone-exists/'.rawurlencode($phone())));
                $r = array_is_list($r) ? ($r[0] ?? []) : $r;

                return ['exists' => (bool) ($r['exists'] ?? false), 'phone' => $r['phone'] ?? $phone(), 'jid' => $r['lid'] ?? null];
            case 'contact_photo':
                $r = $this->call(fn () => $api(15)->get('/profile-picture', ['phone' => $phone()]));
                $r = array_is_list($r) ? ($r[0] ?? []) : $r;

                return ['url' => $r['link'] ?? null];
            case 'contact_info':
                $r = $this->call(fn () => $api(15)->get('/contacts/'.rawurlencode($phone())));

                return ['name' => $r['name'] ?? $r['notify'] ?? null, 'status' => $r['about'] ?? null, 'verified_name' => $r['vname'] ?? null, 'business' => null];
            case 'block':
            case 'unblock':
                $this->call(fn () => $api()->post('/contacts/modify-blocked', ['phone' => $phone(), 'action' => $action]));

                return $ok;
            case 'archive':
            case 'unarchive':
            case 'pin':
            case 'unpin':
            case 'mute':
            case 'unmute':
            case 'mark_unread':
            case 'clear_chat':
            case 'delete_chat':
                $op = ['mark_unread' => 'unread', 'clear_chat' => 'clear', 'delete_chat' => 'delete'][$action] ?? $action;
                $this->call(fn () => $api()->post('/modify-chat', ['phone' => $phone(), 'action' => $op]));

                return $ok;
            case 'labels':
                $r = $this->call(fn () => $api(15)->get('/tags'));

                return ['items' => array_values(array_map(fn ($t) => ['id' => (string) ($t['id'] ?? ''), 'name' => (string) ($t['name'] ?? ''), 'color' => $t['color'] ?? null], array_is_list($r) ? $r : []))];
            case 'label_add':
            case 'label_remove':
                $tag = rawurlencode((string) ($args['label_id'] ?? ''));
                $this->call(fn () => $api()->put('/chats/'.rawurlencode($phone()).'/tags/'.$tag.'/'.($action === 'label_add' ? 'add' : 'remove')));

                return $ok;
            case 'groups':
                $r = $this->call(fn () => $api()->get('/groups', ['page' => 1, 'pageSize' => 200]));

                return ['items' => array_values(array_map(fn ($g) => ['id' => (string) ($g['phone'] ?? ''), 'name' => (string) ($g['name'] ?? ''), 'participants' => null], array_is_list($r) ? $r : []))];
            case 'group_info':
                $g = $this->call(fn () => $api()->get('/group-metadata/'.rawurlencode($group())));

                return [
                    'id' => (string) ($g['phone'] ?? $group()),
                    'name' => $g['subject'] ?? null,
                    'description' => $g['description'] ?? null,
                    'owner' => $g['owner'] ?? null,
                    'participants' => array_values(array_map(fn ($p) => ['phone' => (string) ($p['phone'] ?? ''), 'admin' => (bool) ($p['isAdmin'] ?? false) || (bool) ($p['isSuperAdmin'] ?? false)], (array) ($g['participants'] ?? []))),
                    'invite_link' => $g['invitationLink'] ?? null,
                ];
            case 'group_create':
                $r = $this->call(fn () => $api()->post('/create-group', ['autoInvite' => true, 'groupName' => (string) ($args['name'] ?? ''), 'phones' => $phones()]));

                return ['id' => (string) ($r['phone'] ?? $r['groupId'] ?? '')];
            case 'group_participants':
                $path = ['add' => '/add-participant', 'remove' => '/remove-participant', 'promote' => '/add-admin', 'demote' => '/remove-admin'][(string) ($args['op'] ?? '')] ?? null;
                if (! $path) {
                    throw new ChannelException('Operação inválida.');
                }
                $body = ['groupId' => $group(), 'phones' => $phones()] + ($path === '/add-participant' ? ['autoInvite' => true] : []);
                $this->call(fn () => $api()->post($path, $body));

                return $ok;
            case 'group_update':
                if (isset($args['name']) && $args['name'] !== '') {
                    $this->call(fn () => $api()->post('/update-group-name', ['groupId' => $group(), 'groupName' => (string) $args['name']]));
                }
                if (isset($args['description'])) {
                    $this->call(fn () => $api()->post('/update-group-description', ['groupId' => $group(), 'groupDescription' => (string) $args['description']]));
                }
                if (! empty($args['photo'])) {
                    $this->call(fn () => $api()->post('/update-group-photo', ['groupId' => $group(), 'groupPhoto' => (string) $args['photo']]));
                }

                return $ok;
            case 'group_invite':
                $r = ! empty($args['reset'])
                    ? $this->call(fn () => $api()->post('/redefine-invitation-link/'.rawurlencode($group())))
                    : $this->call(fn () => $api()->get('/group-invitation-link/'.rawurlencode($group())));

                return ['link' => $r['invitationLink'] ?? $r['link'] ?? null];
            case 'group_leave':
                $this->call(fn () => $api()->post('/leave-group', ['groupId' => $group()]));

                return $ok;
            case 'profile':
                $me = $this->call(fn () => $api(15)->get('/device'));

                return ['name' => $me['name'] ?? null, 'status' => null, 'phone' => $me['phone'] ?? null, 'photo' => $me['imgUrl'] ?? null, 'business' => $me['isBusiness'] ?? null];
            case 'profile_update':
                foreach (['name' => '/profile-name', 'status' => '/profile-description', 'photo' => '/profile-picture'] as $k => $path) {
                    if (isset($args[$k]) && $args[$k] !== '') {
                        $this->call(fn () => $api()->put($path, ['value' => (string) $args[$k]]));
                    }
                }

                return $ok;
            case 'forward':
                $this->call(fn () => $api()->post('/forward-message', ['phone' => self::digits((string) ($args['to_phone'] ?? '')), 'messageId' => (string) ($args['message_id'] ?? ''), 'messagePhone' => $phone()]));

                return $ok;
            case 'pin_message':
                $this->call(fn () => $api()->post('/pin-message', [
                    'phone' => $phone(), 'messageId' => (string) ($args['message_id'] ?? ''),
                    'messageAction' => ! empty($args['unpin']) ? 'unpin' : 'pin',
                    'pinMessageDuration' => in_array($args['duration'] ?? '', ['24_hours', '7_days', '30_days'], true) ? $args['duration'] : '7_days',
                ]));

                return $ok;
        }

        throw new ChannelException('A Z-API não oferece esta função.');
    }
}
