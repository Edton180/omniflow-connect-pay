<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Jobs\RefreshContactAvatar;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * contact-photos-refresh: busca agora a foto de perfil do WhatsApp dos contatos.
 *  {tenant_id?, contact_ids?: list<string>}
 * Com contact_ids, busca desses contatos (até 200). Sem, busca dos contatos da empresa que ainda
 * não têm foto (os 200 mais recentes). Cada busca roda na fila (RefreshContactAvatar), pelo canal
 * da última conversa do contato ou, sem conversa, pelo primeiro número de WhatsApp da empresa.
 *
 * Quem manda mensagem já tem a foto buscada sozinha; isto cobre quem entrou por importação,
 * sincronização da agenda ou extração de grupos.
 */
class ContactPhotosRefresh extends ServerFunction
{
    public const MAX = 200;

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenantId = (string) ($request->input('tenant_id') ?: ($viewer->profileTenantId ?? $viewer->tenantIds[0] ?? ''));
        if ($tenantId === '' || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Selecione a empresa.');
        }

        $channels = DB::table('channels')->where('tenant_id', $tenantId)->get(['id', 'type'])
            ->filter(fn ($c) => RefreshContactAvatar::channelHasPhotos((array) $c))->keyBy('id');
        if ($channels->isEmpty()) {
            $this->fail('Nenhum canal desta empresa oferece foto de perfil (WhatsApp pela API BOB/Evolution Go ou Z-API, Telegram, Facebook ou Instagram).');
        }
        $fallback = $channels->first(fn ($c) => in_array($c->type, ['whatsapp_bob', 'evolution_go', 'zapi'], true)) ?? $channels->first();

        $q = DB::table('contacts')->where('tenant_id', $tenantId);
        $ids = array_values(array_filter(array_map('strval', (array) $request->input('contact_ids', []))));
        if ($ids) {
            $q->whereIn('id', array_slice($ids, 0, self::MAX));
        } else {
            $q->where(fn ($w) => $w->whereNull('avatar_url')->orWhere('avatar_url', ''))->whereNotNull('phone')->where('phone', '<>', '')
                ->orderByDesc('updated_at')->limit(self::MAX);
        }
        $contacts = $q->pluck('id')->all();

        $db = Store::system();
        $queued = 0;
        foreach ($contacts as $id) {
            $last = DB::table('tickets')->where('tenant_id', $tenantId)->where('contact_id', $id)->whereIn('channel_id', $channels->keys())
                ->orderByDesc('updated_at')->value('channel_id');
            $channel = $db->find('channels', (string) ($last ?: $fallback->id));
            if (! $channel) {
                continue;
            }
            $job = new RefreshContactAvatar($channel['id'], $id);
            // Sem fila de verdade, roda depois de responder, para a tela não esperar 200 downloads
            config('queue.default') === 'sync' && ! app()->runningInConsole() ? dispatch($job)->afterResponse() : dispatch($job);
            $queued++;
        }

        return ['success' => true, 'queued' => $queued];
    }
}
