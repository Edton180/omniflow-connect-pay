<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * unique-contacts {months?=6, tz?}: contatos únicos atendidos por mês em cada empresa (quem abriu
 * ou teve pelo menos um atendimento no mês). Só o super admin: base para cobrança por uso e
 * para ver o crescimento de cada cliente.
 */
class UniqueContacts extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        if (! $viewer->isSuperAdmin) {
            $this->fail('Só o super admin vê estes números.', 403);
        }
        $months = max(1, min(12, (int) $request->input('months', 6)));
        $tz = in_array($request->input('tz'), timezone_identifiers_list(), true) ? $request->input('tz') : 'America/Sao_Paulo';
        $now = CarbonImmutable::now($tz);
        $offset = $now->format('P');
        $labels = [];
        for ($i = $months - 1; $i >= 0; $i--) {
            $labels[] = $now->startOfMonth()->subMonths($i)->format('Y-m');
        }
        $from = $now->startOfMonth()->subMonths($months - 1)->utc()->format('Y-m-d H:i:s');

        $rows = DB::table('tickets')->where('created_at', '>=', $from)->whereNotNull('contact_id')
            ->selectRaw("tenant_id, DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '$offset'), '%Y-%m') as month, COUNT(DISTINCT contact_id) as contacts")
            ->groupBy('tenant_id', 'month')->get();
        $names = DB::table('tenants')->whereIn('id', $rows->pluck('tenant_id')->unique())->pluck('name', 'id');

        $tenants = [];
        $totals = array_fill_keys($labels, 0);
        foreach ($rows as $r) {
            if (! isset($totals[$r->month])) {
                continue;
            }
            $tenants[$r->tenant_id] ??= ['id' => $r->tenant_id, 'name' => $names[$r->tenant_id] ?? '—', 'months' => array_fill_keys($labels, 0)];
            $tenants[$r->tenant_id]['months'][$r->month] = (int) $r->contacts;
            $totals[$r->month] += (int) $r->contacts;
        }
        $tenants = array_values($tenants);
        usort($tenants, fn ($a, $b) => end($b['months']) <=> end($a['months']) ?: strcmp($a['name'], $b['name']));

        return ['success' => true, 'months' => $labels, 'totals' => $totals, 'tenants' => $tenants];
    }
}
