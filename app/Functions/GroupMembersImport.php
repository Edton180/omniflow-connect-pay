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
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * group-members-import: salva em Contatos os membros de grupos do WhatsApp, extraídos pela API BOB.
 *  {channel_id, groups?: list<string>, only_admins?, exclude_admins?, tag?}
 * Sem groups, lê todos os grupos do número. Quem está em mais de um grupo vira um contato só.
 * Contato que já existe (mesmo telefone) não é duplicado: ganha a etiqueta e o nome, se faltava.
 * Devolve os IDs e os telefones para a tela já montar um disparo ou uma adição em grupo.
 *
 * Membros com número oculto (@lid) não têm telefone e ficam de fora (contados em hidden).
 */
class GroupMembersImport extends ServerFunction
{
    public function __construct(private readonly ChannelManager $channels) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $db = Store::system();
        $channel = $db->find('channels', (string) $request->input('channel_id'));
        if (! $channel || ! $viewer->canAccessTenant($channel['tenant_id'])) {
            $this->fail('Canal não encontrado.', 404);
        }
        $tenant = $channel['tenant_id'];
        // Extrair contatos é tratamento de dados pessoais: só administradores
        $this->requireAdmin($viewer, $tenant);

        $driver = ChannelManager::supports($channel['type']) ? $this->channels->driver($channel['type']) : null;
        if (! $driver instanceof ChannelAdmin || ! in_array('group_members', $driver->adminActions($channel), true)) {
            $this->fail('Este canal não extrai membros de grupos. Use um número conectado pela API BOB.');
        }

        $groups = array_values(array_filter(array_map('strval', (array) $request->input('groups', []))));
        try {
            $res = $driver->admin($channel, 'group_members', [
                'groups' => $groups,
                'only_admins' => (bool) $request->boolean('only_admins'),
                'exclude_admins' => (bool) $request->boolean('exclude_admins'),
            ]);
        } catch (Throwable $e) {
            $this->fail('O canal recusou: '.mb_substr($e->getMessage(), 0, 300));
        }

        $names = [];
        foreach ((array) ($res['groups'] ?? []) as $g) {
            $names[(string) ($g['jid'] ?? '')] = (string) ($g['name'] ?? '');
        }
        $tag = mb_substr(trim((string) $request->input('tag', '')), 0, 60);

        $created = $updated = 0;
        $ids = $phones = [];
        foreach ((array) ($res['members'] ?? []) as $m) {
            $phone = preg_replace('/\D+/', '', (string) ($m['phone'] ?? ''));
            if (strlen($phone) < 8 || strlen($phone) > 15) {
                continue;
            }
            $phones[] = $phone;
            $name = trim((string) ($m['name'] ?? ''));
            $groupNames = array_values(array_filter(array_map(fn ($j) => $names[(string) $j] ?? '', (array) ($m['groups'] ?? []))));
            $existing = DB::table('contacts')->where('tenant_id', $tenant)->where('phone', $phone)->first(['id']);
            if (! $existing) {
                $row = $db->insert('contacts', [
                    'tenant_id' => $tenant,
                    'name' => $name !== '' ? $name : $phone,
                    'phone' => $phone,
                    'tags' => $tag !== '' ? [$tag] : [],
                    'metadata' => ['source' => 'group', 'channel_id' => $channel['id'], 'groups' => $groupNames],
                ]);
                $ids[] = $row['id'];
                $created++;

                continue;
            }
            $contact = $db->find('contacts', $existing->id);
            $update = [];
            if ($name !== '' && (! $contact['name'] || $contact['name'] === $phone)) {
                $update['name'] = $name;
            }
            $tags = array_values(array_filter((array) ($contact['tags'] ?? [])));
            if ($tag !== '' && ! in_array($tag, $tags, true)) {
                $update['tags'] = [...$tags, $tag];
            }
            if ($update) {
                $db->update('contacts', $contact['id'], $update);
                $updated++;
            }
            $ids[] = $contact['id'];
        }

        Audit::log('contacts.group_import', ['groups' => count($names), 'created' => $created, 'updated' => $updated, 'tag' => $tag ?: null], 'channels', $channel['id'], $tenant, $viewer->id);

        return [
            'success' => true,
            'groups' => array_values((array) ($res['groups'] ?? [])),
            'total' => count($ids),
            'created' => $created,
            'updated' => $updated,
            'hidden' => (int) ($res['hidden'] ?? 0),
            'contact_ids' => $ids,
            'phones' => $phones,
        ];
    }
}
