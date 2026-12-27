<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * dashboard-stats {tenantId?, days?=7, tz?}: números e gráficos do painel numa chamada só,
 * somados no banco (em vez de dezenas de consultas pela tela).
 * Sem tenantId: visão global, só para o super admin.
 */
class DashboardStats extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = $request->input('tenantId') ?: null;
        if ($tenant ? ! $viewer->canAccessTenant($tenant) : ! ($viewer->isSuperAdmin || $viewer->platformAreas)) {
            $this->fail('Sem acesso a estes números.', 403);
        }
        $days = max(1, min(90, (int) $request->input('days', 7)));
        $tz = in_array($request->input('tz'), timezone_identifiers_list(), true) ? $request->input('tz') : 'America/Sao_Paulo';
        $today = CarbonImmutable::now($tz)->startOfDay();
        $from = $today->subDays($days - 1);
        $fromUtc = $from->utc()->format('Y-m-d H:i:s');
        $todayUtc = $today->utc()->format('Y-m-d H:i:s');
        $weekUtc = now()->utc()->subDays(7)->format('Y-m-d H:i:s');
        $offset = $today->format('P'); // agrupa por dia no fuso de quem vê

        $t = fn (string $table, string $col = 'tenant_id'): Builder => DB::table($table)->when($tenant, fn ($q) => $q->where($col, $tenant));
        $msgs = fn (): Builder => DB::table('messages as m')->when($tenant, fn ($q) => $q->join('tickets as tk', 'tk.id', '=', 'm.ticket_id')->where('tk.tenant_id', $tenant));
        $day = fn (string $col) => DB::raw("DATE(CONVERT_TZ($col, '+00:00', '$offset')) as d");

        $counts = [
            'tickets_open' => $t('tickets')->where('status', 'open')->count(),
            'tickets_pending' => $t('tickets')->where('status', 'pending')->count(),
            'tickets_in_progress' => $t('tickets')->where('status', 'in_progress')->count(),
            'tickets_closed' => $t('tickets')->where('status', 'closed')->count(),
            'tickets_total' => $t('tickets')->count(),
            'messages_today' => $msgs()->where('m.created_at', '>=', $todayUtc)->count(),
            'messages_week' => $msgs()->where('m.created_at', '>=', $weekUtc)->count(),
            'contacts' => $t('contacts')->count(),
            'leads' => $t('crm_leads')->whereNull('deleted_at')->count(),
            'products' => $t('products')->count(),
            'service_orders' => $t('service_orders')->count(),
            'channels' => $t('channels')->count(),
            'channels_active' => $t('channels')->where('status', 'active')->count(),
            'broadcasts_scheduled' => $t('broadcast_campaigns')->where('status', 'scheduled')->count(),
            'avg_satisfaction' => round((float) $t('evaluations')->avg(DB::raw('score * 5 / COALESCE(scale, 5)')), 1), // 0 a 5 em qualquer escala
            'invoices_pending' => $t('invoices')->where('status', 'pending')->count(),
            'revenue_total' => (float) $t('payments')->where('status', 'completed')->sum('amount'),
        ];
        if (! $tenant) {
            $counts += [
                'tenants' => DB::table('tenants')->count(),
                'tenants_active' => DB::table('tenants')->where('is_active', true)->count(),
                'users' => DB::table('profiles')->count(),
            ];
        }

        $series = fn (Builder $q, string $col, string $agg = 'count(*)') => $q->where($col, '>=', $fromUtc)
            ->groupBy('d')->select($day($col), DB::raw("$agg as v"))->pluck('v', 'd');
        $msgDay = $series($msgs(), 'm.created_at');
        $openDay = $series($t('tickets'), 'created_at');
        $closedDay = $series($t('tickets')->where('status', 'closed'), 'closed_at');
        $revDay = $series($t('payments')->where('status', 'completed'), 'created_at', 'sum(amount)');

        $trend = [];
        for ($i = 0; $i < $days; $i++) {
            $d = $from->addDays($i)->format('Y-m-d');
            $trend[] = [
                'date' => $d,
                'messages' => (int) ($msgDay[$d] ?? 0),
                'opened' => (int) ($openDay[$d] ?? 0),
                'closed' => (int) ($closedDay[$d] ?? 0),
                'revenue' => round((float) ($revDay[$d] ?? 0), 2),
            ];
        }
        $byType = $t('channels')->groupBy('type')->select('type', DB::raw('count(*) as v'))->pluck('v', 'type');

        return [
            'success' => true,
            'counts' => $counts,
            'trend' => $trend,
            'channels_by_type' => collect($byType)->map(fn ($v, $k) => ['name' => $k, 'value' => (int) $v])->values(),
        ];
    }
}
