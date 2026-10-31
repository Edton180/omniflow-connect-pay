<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** Administradores disponíveis para o chat interno de suporte. */
class ListSupportAdmins extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $tenantId = $viewer->profileTenantId;
        $rows = DB::table('user_roles')->whereIn('role', ['super_admin', 'tenant_admin'])->get(['user_id', 'role', 'tenant_id']);

        $map = [];
        foreach ($rows as $r) {
            if ($r->role !== 'super_admin' && (! $tenantId || $r->tenant_id !== $tenantId)) {
                continue;
            }
            $map[$r->user_id] ??= ['roles' => [], 'sameTenant' => false];
            if (! in_array($r->role, $map[$r->user_id]['roles'], true)) {
                $map[$r->user_id]['roles'][] = $r->role;
            }
            if ($tenantId && $r->tenant_id === $tenantId) {
                $map[$r->user_id]['sameTenant'] = true;
            }
        }
        if (! $map) {
            return ['success' => true, 'admins' => [], 'tenantId' => $tenantId];
        }

        $online = DB::table('user_presence')->whereIn('user_id', array_keys($map))->get()->keyBy('user_id');
        $admins = DB::table('profiles')->whereIn('id', array_keys($map))->get(['id', 'full_name', 'avatar_url', 'phone', 'tenant_id'])
            ->map(function ($p) use ($map, $online) {
                $presence = $online[$p->id] ?? null;
                $isOnline = (bool) ($presence->is_online ?? false);
                $status = $isOnline ? ($presence->status ?: 'available') : 'offline';

                return [
                    'id' => $p->id,
                    'full_name' => $p->full_name,
                    'avatar_url' => $p->avatar_url,
                    'phone' => $p->phone,
                    'tenant_id' => $p->tenant_id,
                    'roles' => $map[$p->id]['roles'],
                    'isOnline' => $isOnline,
                    'status' => $status === 'online' ? 'available' : $status,
                    'sameTenant' => $map[$p->id]['sameTenant'],
                ];
            })->all();

        $withoutSelf = array_values(array_filter($admins, fn ($a) => $a['id'] !== $viewer->id));
        if ($withoutSelf) {
            $admins = $withoutSelf;
        }
        $priority = fn ($a) => $a['sameTenant'] ? 0 : (in_array('super_admin', $a['roles'], true) ? 1 : 2);
        usort($admins, fn ($a, $b) => [$priority($a), mb_strtolower((string) $a['full_name'])] <=> [$priority($b), mb_strtolower((string) $b['full_name'])]);

        return ['success' => true, 'tenantId' => $tenantId, 'admins' => $admins];
    }
}
