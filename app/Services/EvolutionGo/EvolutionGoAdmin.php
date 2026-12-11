<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\EvolutionGo;

use App\Services\Channels\ChannelException;
use App\Services\WhatsappBob\WhatsappBobService;

/**
 * Funções de gestão da Evolution Go (ver docs/evolution-go/oficial/swagger.yaml):
 * /user/*, /chat/*, /label/*, /unlabel/*, /group/*.
 */
trait EvolutionGoAdmin
{
    /** Extração e tarefas em massa feitas pela própria API BOB. */
    public const BOB_ACTIONS = [
        'group_members', 'group_active', 'group_add', 'chat_contacts', 'number_filter', 'invite_check',
        'bulk_start', 'bulk_list', 'bulk_job', 'bulk_control',
        'group_rules', // regras do grupo na criação (BOB 2.8.0+)
    ];

    /**
     * Regras opcionais do grupo novo (BOB 2.8.0+): só admins enviam, editam, adicionam,
     * compartilham o histórico; aprovação de entrada. Versões antigas ignoram os campos.
     */
    private static function groupRules(array $args): array
    {
        $r = is_array($args['rules'] ?? null) ? $args['rules'] : [];
        $out = [];
        foreach (['announce', 'locked', 'approval'] as $k) {
            if (array_key_exists($k, $r)) {
                $out[$k] = (bool) $r[$k];
            }
        }
        if (array_key_exists('admins_add', $r)) {
            $out['memberAddMode'] = $r['admins_add'] ? 'admin_add' : 'all_member_add';
        }
        if (array_key_exists('admins_share_history', $r)) {
            $out['shareHistoryMode'] = $r['admins_share_history'] ? 'admin_share' : 'all_member_share';
        }

        return $out;
    }

    public function adminActions(array $channel): array
    {
        $actions = [
            'check_number', 'contact_photo', 'contact_info', 'block', 'unblock', 'blocklist',
            'archive', 'unarchive', 'pin', 'unpin', 'mute', 'unmute',
            'labels', 'label_add', 'label_remove', 'label_edit',
            'groups', 'group_info', 'group_create', 'group_participants', 'group_update', 'group_invite', 'group_leave',
            'profile', 'profile_update',
        ];
        // Rotas /tools/* e /bulk/* só existem na API WhatsApp BOB (2.6.0+), não na Evolution Go
        if (($channel['type'] ?? null) === WhatsappBobService::TYPE) {
            array_push($actions, ...self::BOB_ACTIONS);
        }

        return $actions;
    }

    public function admin(array $channel, string $action, array $args = [], ?array $contact = null): array
    {
        $client = $this->clientFor($channel);
        $token = $this->token($channel);
        $call = fn (string $method, string $path, array $payload = []) => $client->request($token, $method, $path, $payload);
        $jid = function () use ($contact, $args): string {
            if (! empty($args['group_id'])) {
                return self::groupJid((string) $args['group_id']);
            }
            if (! $contact) {
                throw new ChannelException('Informe o contato.');
            }
            $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
            foreach (['whatsapp_jid', 'group_jid'] as $k) {
                if (! empty($meta[$k]) && str_contains((string) $meta[$k], '@')) {
                    return (string) $meta[$k];
                }
            }

            $to = $this->recipient($contact);

            return str_contains($to, '@') ? $to : $to.'@s.whatsapp.net';
        };
        $number = fn () => ! empty($args['phone']) ? self::digits((string) $args['phone']) : explode('@', $jid())[0];
        $phones = fn () => array_values(array_filter(array_map(fn ($p) => self::digits((string) $p), (array) ($args['phones'] ?? []))));

        switch ($action) {
            case 'check_number':
                $res = $client->checkNumbers($token, [$number()]);
                $row = ($res['Users'] ?? $res)[0] ?? [];

                return ['exists' => (bool) ($row['IsInWhatsapp'] ?? $row['isInWhatsapp'] ?? $row['exists'] ?? false), 'phone' => $number(), 'jid' => $row['JID'] ?? $row['jid'] ?? null];
            case 'contact_photo':
                return ['url' => $client->avatarUrl($token, $number())];
            case 'contact_info':
                $users = $call('post', '/user/info', ['number' => [$number()]])['data']['Users'] ?? [];
                $u = is_array($users) ? (array) (reset($users) ?: []) : [];

                return ['status' => $u['Status'] ?? null, 'verified_name' => $u['VerifiedName']['Details']['VerifiedName'] ?? null, 'business' => ! empty($u['VerifiedName'])];
            case 'block':
            case 'unblock':
                $call('post', '/user/'.$action, ['number' => $number()]);

                return ['ok' => true];
            case 'blocklist':
                $data = $call('get', '/user/blocklist')['data'] ?? [];
                $list = $data['JIDs'] ?? $data['jids'] ?? (array_is_list((array) $data) ? $data : []);

                return ['items' => array_values(array_map(fn ($j) => explode('@', (string) (is_array($j) ? ($j['JID'] ?? '') : $j))[0], (array) $list))];
            case 'archive':
            case 'unarchive':
            case 'pin':
            case 'unpin':
            case 'mute':
            case 'unmute':
                $call('post', '/chat/'.$action, ['chat' => $jid()]);

                return ['ok' => true];
            case 'labels':
                $data = $call('get', '/label/list')['data'] ?? [];

                return ['items' => array_values(array_map(fn ($l) => [
                    'id' => (string) ($l['LabelID'] ?? $l['labelId'] ?? $l['id'] ?? $l['ID'] ?? ''),
                    'name' => (string) ($l['Name'] ?? $l['name'] ?? ''),
                    'color' => $l['Color'] ?? $l['color'] ?? null,
                ], (array) $data))];
            case 'label_add':
            case 'label_remove':
                $call('post', $action === 'label_add' ? '/label/chat' : '/unlabel/chat', ['jid' => $jid(), 'labelId' => (string) ($args['label_id'] ?? '')]);

                return ['ok' => true];
            case 'label_edit':
                $call('post', '/label/edit', ['labelId' => (string) ($args['label_id'] ?? ''), 'name' => (string) ($args['name'] ?? ''), 'color' => (int) ($args['color'] ?? 0), 'deleted' => (bool) ($args['deleted'] ?? false)]);

                return ['ok' => true];
            case 'groups':
                $data = $call('get', '/group/myall')['data'] ?? [];

                return ['items' => array_values(array_map(fn ($g) => [
                    'id' => (string) ($g['JID'] ?? $g['jid'] ?? ''),
                    'name' => (string) ($g['GroupName']['Name'] ?? $g['Name'] ?? $g['name'] ?? ''),
                    'participants' => count((array) ($g['Participants'] ?? [])),
                    'is_community' => (bool) ($g['IsParent'] ?? $g['GroupParent']['IsParent'] ?? false),
                    'community_id' => ((string) ($g['LinkedParentJID'] ?? $g['GroupLinkedParent']['LinkedParentJID'] ?? '')) ?: null,
                ], (array) $data))];
            case 'group_info':
                $g = $call('post', '/group/info', ['groupJid' => $jid()])['data'] ?? [];

                return [
                    'id' => (string) ($g['JID'] ?? $jid()),
                    'name' => $g['GroupName']['Name'] ?? $g['Name'] ?? null,
                    'description' => $g['GroupTopic']['Topic'] ?? $g['Topic'] ?? null,
                    'owner' => isset($g['OwnerJID']) ? explode('@', (string) $g['OwnerJID'])[0] : null,
                    'participants' => array_values(array_map(fn ($p) => [
                        'phone' => self::participantPhone($p),
                        'name' => ((string) ($p['DisplayName'] ?? '')) ?: null,
                        'admin' => (bool) ($p['IsAdmin'] ?? false) || (bool) ($p['IsSuperAdmin'] ?? false),
                    ], (array) ($g['Participants'] ?? []))),
                    'invite_link' => null,
                ];
            case 'group_create':
                $g = $call('post', '/group/create', ['groupName' => (string) ($args['name'] ?? ''), 'participants' => $phones()] + self::groupRules($args))['data'] ?? [];

                return ['id' => (string) ($g['JID'] ?? $g['jid'] ?? '')];
            case 'group_participants':
                $op = (string) ($args['op'] ?? '');
                if (! in_array($op, ['add', 'remove', 'promote', 'demote'], true)) {
                    throw new ChannelException('Operação inválida.');
                }
                $data = $call('post', '/group/participant', ['groupJid' => $jid(), 'action' => $op, 'participants' => $phones()])['data'] ?? [];

                // O WhatsApp responde por participante: 403 = a pessoa não aceita ser adicionada, 409 = já está no grupo
                return ['ok' => true, 'results' => array_values(array_map(fn ($p) => [
                    'phone' => self::participantPhone($p),
                    'error' => (int) ($p['Error'] ?? 0),
                ], array_filter(is_array($data) && array_is_list($data) ? $data : [], 'is_array')))];
            case 'group_update':
                if (isset($args['name']) && $args['name'] !== '') {
                    $call('post', '/group/name', ['groupJid' => $jid(), 'name' => (string) $args['name']]);
                }
                if (isset($args['description'])) {
                    $call('post', '/group/description', ['groupJid' => $jid(), 'description' => (string) $args['description']]);
                }
                if (! empty($args['photo'])) {
                    $call('post', '/group/photo', ['groupJid' => $jid(), 'image' => (string) $args['photo']]);
                }

                return ['ok' => true];
            case 'group_invite':
                $d = $call('post', '/group/invitelink', ['groupJid' => $jid(), 'reset' => (bool) ($args['reset'] ?? false)])['data'] ?? [];

                return ['link' => is_string($d) ? $d : ($d['link'] ?? $d['InviteLink'] ?? $d['inviteLink'] ?? null)];
            case 'group_leave':
                $call('post', '/group/leave', ['groupJid' => $jid()]);

                return ['ok' => true];
            case 'group_members':
                // Participantes de vários grupos de uma vez, sem repetir quem está em mais de um.
                // Sem groups, a BOB lê todos os grupos da instância.
                return $call('post', '/tools/group/members', [
                    'groups' => array_values(array_filter(array_map('strval', (array) ($args['groups'] ?? [])))),
                    'onlyAdmins' => (bool) ($args['only_admins'] ?? false),
                    'excludeAdmins' => (bool) ($args['exclude_admins'] ?? false),
                ])['data'] ?? [];
            case 'group_active':
                // Quem escreveu no grupo nos últimos dias (depende do histórico da BOB).
                return $call('post', '/tools/group/active', [
                    'groupJid' => $jid(),
                    'days' => max(1, min(365, (int) ($args['days'] ?? 30))),
                ])['data'] ?? [];
            case 'group_add':
                // Adiciona uma pessoa e diz o que aconteceu: added, member, refused, invited, failed.
                return $call('post', '/tools/group/add', [
                    'groupJid' => $jid(),
                    'number' => $number(),
                    'inviteFallback' => (bool) ($args['invite_fallback'] ?? false),
                    'inviteText' => (string) ($args['invite_text'] ?? ''),
                ])['data'] ?? [];
            case 'chat_contacts':
                return $call('get', '/tools/chat/contacts')['data'] ?? [];
            case 'number_filter':
                return $call('post', '/tools/number/filter', ['numbers' => $phones()])['data'] ?? [];
            case 'invite_check':
                return $call('post', '/tools/invite/check', [
                    'links' => array_values(array_filter(array_map('strval', (array) ($args['links'] ?? [])))),
                ])['data'] ?? [];
            case 'bulk_start':
                return $this->bulkStart($call, $args);
            case 'bulk_list':
                return $call('get', '/bulk/list')['data'] ?? [];
            case 'bulk_job':
                return $call('get', '/bulk/'.self::jobId($args))['data'] ?? [];
            case 'bulk_control':
                $op = (string) ($args['op'] ?? '');
                if (! in_array($op, ['pause', 'resume', 'cancel'], true)) {
                    throw new ChannelException('Use pause, resume ou cancel.');
                }

                return $call('post', '/bulk/'.self::jobId($args).'/'.$op)['data'] ?? [];
            case 'profile':
                $fresh = $this->refreshStatus($channel);
                $cfg = is_array($fresh['config'] ?? null) ? $fresh['config'] : (array) ($channel['config'] ?? []);
                $phone = self::digits((string) ($cfg['phone'] ?? $cfg['number'] ?? ''));

                return ['name' => $cfg['profile_name'] ?? null, 'status' => null, 'phone' => $phone ?: null, 'photo' => $phone ? $client->avatarUrl($token, $phone) : null, 'business' => null];
            case 'profile_update':
                if (! empty($args['name'])) {
                    $call('post', '/user/profileName', ['name' => (string) $args['name']]);
                }
                if (isset($args['status']) && $args['status'] !== '') {
                    $call('post', '/user/profileStatus', ['status' => (string) $args['status']]);
                }
                if (! empty($args['photo'])) {
                    $call('post', '/user/profilePicture', ['image' => (string) $args['photo']]);
                }

                return ['ok' => true];
        }

        throw new ChannelException('A Evolution Go não oferece esta função.');
    }

    /**
     * Começa uma tarefa em massa na BOB: adicionar uma lista a um grupo, mandar a mesma mensagem
     * para vários números ou criar vários grupos. A BOB cuida do ritmo, da pausa automática
     * quando o WhatsApp limita o número e do relatório item a item.
     *
     * @param  callable(string, string, array): array  $call
     */
    private function bulkStart(callable $call, array $args): array
    {
        $interval = (int) ($args['interval_seconds'] ?? 0);
        $label = mb_substr((string) ($args['label'] ?? ''), 0, 120);
        $numbers = array_values(array_filter(array_map(fn ($p) => self::digits((string) $p), (array) ($args['numbers'] ?? ($args['phones'] ?? [])))));

        switch ((string) ($args['kind'] ?? '')) {
            case 'group_add':
                $group = (string) ($args['group_id'] ?? '');
                if ($group === '') {
                    throw new ChannelException('Escolha o grupo de destino.');
                }

                return $call('post', '/bulk/group/add', [
                    'groupJid' => self::groupJid($group),
                    'numbers' => $numbers,
                    'intervalSeconds' => $interval,
                    'inviteFallback' => (bool) ($args['invite_fallback'] ?? false),
                    'inviteText' => (string) ($args['invite_text'] ?? ''),
                    'label' => $label,
                ])['data'] ?? [];
            case 'send':
                return $call('post', '/bulk/send', [
                    'numbers' => $numbers,
                    'text' => (string) ($args['text'] ?? ''),
                    'url' => (string) ($args['url'] ?? ''),
                    'type' => (string) ($args['type'] ?? ''),
                    'filename' => (string) ($args['filename'] ?? ''),
                    'mimetype' => (string) ($args['mimetype'] ?? ''),
                    'intervalSeconds' => $interval,
                    'label' => $label,
                ])['data'] ?? [];
            case 'group_create':
                return $call('post', '/bulk/group/create', [
                    'names' => array_values(array_filter(array_map('strval', (array) ($args['names'] ?? [])))),
                    'participants' => $numbers,
                    'description' => (string) ($args['description'] ?? ''),
                    'intervalSeconds' => $interval,
                    'label' => $label,
                ] + self::groupRules($args))['data'] ?? [];
        }

        throw new ChannelException('Tipo de tarefa inválido: use group_add, send ou group_create.');
    }

    /** ID da tarefa em massa, só com os caracteres que a BOB gera. */
    private static function jobId(array $args): string
    {
        $id = preg_replace('/[^a-zA-Z0-9-]/', '', (string) ($args['job_id'] ?? ''));
        if ((string) $id === '') {
            throw new ChannelException('Informe a tarefa.');
        }

        return (string) $id;
    }

    /**
     * Telefone do participante. Com o número oculto o WhatsApp só mostra um identificador (@lid),
     * que não é telefone: nesse caso devolve vazio.
     */
    private static function participantPhone(array $p): string
    {
        foreach (['PhoneNumber', 'JID'] as $k) {
            $jid = (string) ($p[$k] ?? '');
            if (str_ends_with($jid, '@s.whatsapp.net')) {
                return self::digits(strtok($jid, '@:'));
            }
        }

        return '';
    }

    private static function groupJid(string $id): string
    {
        return str_contains($id, '@') ? $id : preg_replace('/-group$/', '', $id).'@g.us';
    }
}
