<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\Drivers\ZApiDriver;
use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * contacts-sync: traz a agenda dos números de WhatsApp conectados para Contatos.
 *  {tenant_id?, channel_id?}  sem channel_id: todos os canais Evolution Go e Z-API ativos da empresa.
 *
 * Só a Evolution Go (/user/contacts) e a Z-API (/contacts) têm lista de contatos na API.
 * WhatsApp oficial, Telegram, Messenger e Instagram não oferecem agenda: os contatos desses
 * canais entram sozinhos quando a pessoa manda mensagem.
 * Contato já existente (mesmo telefone) não é duplicado; o nome só é preenchido quando falta.
 */
class ContactsSync extends ServerFunction
{
    public const TYPES = ['evolution_go', 'whatsapp_bob', 'zapi'];

    public function __construct(private readonly ChannelManager $channels) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenantId = (string) ($request->input('tenant_id') ?: ($viewer->profileTenantId ?? $viewer->tenantIds[0] ?? ''));
        if ($tenantId === '' || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Selecione a empresa.');
        }
        $this->requireAdmin($viewer, $tenantId);

        $q = DB::table('channels')->where('tenant_id', $tenantId)->whereIn('type', self::TYPES);
        if ($id = $request->input('channel_id')) {
            $q->where('id', $id);
        }
        $channels = $q->pluck('id');
        if ($channels->isEmpty()) {
            $this->fail('Nenhum WhatsApp (Evolution Go ou Z-API) conectado nesta empresa. Os contatos dos outros canais entram sozinhos quando a pessoa manda mensagem.');
        }

        $db = Store::system();
        $created = $updated = $total = 0;
        $errors = [];
        foreach ($channels as $id) {
            $channel = $db->find('channels', $id);
            try {
                $list = $channel['type'] === 'zapi'
                    ? app(ZApiDriver::class)->listContacts($channel)
                    : $this->evolution($channel);
            } catch (Throwable $e) {
                $errors[] = $channel['name'].': '.mb_substr($e->getMessage(), 0, 200);

                continue;
            }
            foreach ($list as $c) {
                $phone = preg_replace('/\D+/', '', (string) $c['phone']);
                if (strlen($phone) < 8 || strlen($phone) > 15) {
                    continue;
                }
                $total++;
                $name = trim((string) ($c['name'] ?? ''));
                $existing = DB::table('contacts')->where('tenant_id', $tenantId)->where('phone', $phone)->first(['id', 'name']);
                if (! $existing) {
                    $db->insert('contacts', ['tenant_id' => $tenantId, 'name' => $name !== '' ? $name : $phone, 'phone' => $phone,
                        'metadata' => ['source' => 'sync', 'channel_id' => $channel['id']]]);
                    $created++;
                } elseif ($name !== '' && (! $existing->name || $existing->name === $phone)) {
                    $db->update('contacts', $existing->id, ['name' => $name]);
                    $updated++;
                }
            }
        }
        if ($total === 0 && $errors) {
            $this->fail('Não foi possível ler os contatos: '.implode(' | ', $errors));
        }

        return ['success' => true, 'total' => $total, 'created' => $created, 'updated' => $updated, 'errors' => $errors];
    }

    /** @return array<int, array{phone:string, name:?string}> */
    private function evolution(array $channel): array
    {
        $svc = EvolutionGoService::forChannel($channel);
        $rows = $svc->clientFor($channel)->contacts($svc->token($channel));
        $out = [];
        foreach ($rows as $r) {
            $jid = (string) ($r['Jid'] ?? $r['jid'] ?? '');
            if (! str_ends_with($jid, '@s.whatsapp.net')) {
                continue; // grupos, listas e @lid não têm telefone
            }
            $name = $r['FullName'] ?? '' ?: ($r['FirstName'] ?? '' ?: ($r['BusinessName'] ?? '' ?: ($r['PushName'] ?? '')));
            $out[] = ['phone' => strtok($jid, '@:'), 'name' => $name ?: null];
        }

        return $out;
    }
}
