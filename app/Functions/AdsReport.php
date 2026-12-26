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
 * ads-report {tenantId, days?=30, platform?, tz?}: de onde vieram os atendimentos e os cards do CRM
 * (anúncio do Meta, Google, site, manual) por campanha e por anúncio, cruzado com o investimento das
 * contas de anúncio conectadas: custo por atendimento, custo por card (CPL), vendas ganhas e ROAS.
 */
class AdsReport extends ServerFunction
{
    private const MAX_ROWS = 20000;

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenantId');
        if ($tenant === '' || ! $viewer->isAdminOf($tenant)) {
            $this->fail('Sem acesso a estes números.', 403);
        }
        $days = max(1, min(365, (int) $request->input('days', 30)));
        $only = in_array($request->input('platform'), ['meta', 'google', 'other'], true) ? $request->input('platform') : null;
        $tz = in_array($request->input('tz'), timezone_identifiers_list(), true) ? $request->input('tz') : 'America/Sao_Paulo';
        $start = CarbonImmutable::now($tz)->startOfDay()->subDays($days - 1);
        $from = $start->utc()->format('Y-m-d H:i:s');

        // anúncio → campanha, pelo que as contas conectadas trouxeram (o Meta só manda o id do anúncio)
        $adInfo = DB::table('ad_spend')->where('tenant_id', $tenant)->orderBy('date')
            ->get(['platform', 'ad_id', 'ad', 'campaign', 'adset'])->keyBy('ad_id');

        $rows = [];
        $platform = fn (array $o) => in_array($o['platform'] ?? null, ['meta', 'google'], true) ? $o['platform'] : 'other';
        $bucket = function (array $o) use (&$rows, $adInfo, $platform) {
            $info = isset($o['ad_id']) ? $adInfo->get((string) $o['ad_id']) : null;
            $p = $platform($o);
            $campaign = $o['campaign'] ?? $info->campaign ?? null;
            $ad = $o['ad'] ?? $info->ad ?? null;
            $key = $p.'|'.mb_strtolower((string) $campaign).'|'.($o['ad_id'] ?? mb_strtolower((string) $ad));
            $rows[$key] ??= ['platform' => $p, 'source' => $o['source'] ?? null, 'campaign' => $campaign, 'adset' => $o['adset'] ?? $info->adset ?? null,
                'ad' => $ad, 'ad_id' => $o['ad_id'] ?? null, 'tickets' => 0, 'leads' => 0, 'won' => 0, 'revenue' => 0.0, 'spend' => 0.0, 'clicks' => 0, 'impressions' => 0];

            return $key;
        };

        $tickets = 0;
        $withOrigin = 0;
        foreach (DB::table('tickets')->where('tenant_id', $tenant)->where('created_at', '>=', $from)->limit(self::MAX_ROWS)->cursor(['origin']) as $t) {
            $tickets++;
            $o = $t->origin ? json_decode($t->origin, true) : null;
            if (! is_array($o) || ($only && $platform($o) !== $only)) {
                continue;
            }
            $withOrigin++;
            $rows[$bucket($o)]['tickets']++;
        }
        $leads = DB::table('crm_leads')->where('tenant_id', $tenant)->whereNull('deleted_at')->where('created_at', '>=', $from)
            ->whereNotNull('origin')->limit(self::MAX_ROWS)->get(['origin', 'status', 'value']);
        foreach ($leads as $l) {
            $o = json_decode((string) $l->origin, true);
            if (! is_array($o) || ($only && $platform($o) !== $only)) {
                continue;
            }
            $k = $bucket($o);
            $rows[$k]['leads']++;
            if ($l->status === 'won') {
                $rows[$k]['won']++;
                $rows[$k]['revenue'] += (float) $l->value;
            }
        }

        // investimento do período: soma no anúncio que já tem linha; anúncio sem atendimento vira linha própria
        $spend = DB::table('ad_spend')->where('tenant_id', $tenant)->where('date', '>=', $start->format('Y-m-d'))
            ->when($only, fn ($q) => $q->where('platform', $only))
            ->groupBy('platform', 'ad_id')
            ->selectRaw('platform, ad_id, MAX(ad) as ad, MAX(campaign) as campaign, MAX(adset) as adset, SUM(spend) as spend, SUM(clicks) as clicks, SUM(impressions) as impressions')
            ->get();
        $byAdId = [];
        foreach ($rows as $k => $r) {
            if ($r['ad_id']) {
                $byAdId[$r['ad_id']] = $k;
            }
        }
        foreach ($spend as $s) {
            $k = $byAdId[$s->ad_id] ?? $this->matchByName($rows, $s) ?? $bucket(['platform' => $s->platform, 'ad_id' => $s->ad_id, 'campaign' => $s->campaign, 'ad' => $s->ad, 'adset' => $s->adset]);
            $rows[$k]['spend'] += (float) $s->spend;
            $rows[$k]['clicks'] += (int) $s->clicks;
            $rows[$k]['impressions'] += (int) $s->impressions;
        }

        $ads = array_values(array_map(fn ($r) => $this->metrics($r), $rows));
        usort($ads, fn ($a, $b) => [$b['spend'], $b['tickets']] <=> [$a['spend'], $a['tickets']]);

        $campaigns = [];
        foreach ($ads as $a) {
            $k = $a['platform'].'|'.mb_strtolower((string) $a['campaign']);
            $campaigns[$k] ??= ['platform' => $a['platform'], 'campaign' => $a['campaign'], 'ads' => 0, 'tickets' => 0, 'leads' => 0, 'won' => 0, 'revenue' => 0.0, 'spend' => 0.0, 'clicks' => 0, 'impressions' => 0];
            $campaigns[$k]['ads']++;
            foreach (['tickets', 'leads', 'won', 'revenue', 'spend', 'clicks', 'impressions'] as $f) {
                $campaigns[$k][$f] += $a[$f];
            }
        }
        $campaigns = array_values(array_map(fn ($c) => $this->metrics($c), $campaigns));
        usort($campaigns, fn ($a, $b) => [$b['spend'], $b['tickets']] <=> [$a['spend'], $a['tickets']]);

        $platforms = [];
        foreach ($campaigns as $c) {
            $platforms[$c['platform']] ??= ['platform' => $c['platform'], 'tickets' => 0, 'leads' => 0, 'won' => 0, 'revenue' => 0.0, 'spend' => 0.0, 'clicks' => 0, 'impressions' => 0];
            foreach (['tickets', 'leads', 'won', 'revenue', 'spend', 'clicks', 'impressions'] as $f) {
                $platforms[$c['platform']][$f] += $c[$f];
            }
        }
        $total = ['tickets' => 0, 'leads' => 0, 'won' => 0, 'revenue' => 0.0, 'spend' => 0.0, 'clicks' => 0, 'impressions' => 0];
        foreach ($platforms as $p) {
            foreach ($total as $f => $_) {
                $total[$f] += $p[$f];
            }
        }

        $accounts = DB::table('ad_accounts')->where('tenant_id', $tenant)->get(['platform', 'currency', 'status', 'synced_at']);

        return [
            'success' => true,
            'days' => $days,
            'tickets_total' => $tickets,
            'tickets_with_origin' => $withOrigin,
            'totals' => $this->metrics($total),
            'platforms' => array_values(array_map(fn ($p) => $this->metrics($p), $platforms)),
            'campaigns' => array_slice($campaigns, 0, 200),
            'ads' => array_slice($ads, 0, 300),
            'accounts' => $accounts->count(),
            'accounts_with_error' => $accounts->where('status', 'error')->count(),
            'currency' => $accounts->pluck('currency')->filter()->first() ?? 'BRL',
            'synced_at' => $accounts->pluck('synced_at')->filter()->max(),
        ];
    }

    /** Anúncio do investimento sem id conhecido: cai na linha de mesmo nome de campanha e anúncio (UTM). */
    private function matchByName(array $rows, object $s): ?string
    {
        foreach ($rows as $k => $r) {
            if ($r['platform'] === $s->platform && ! $r['ad_id'] && $r['campaign'] !== null
                && mb_strtolower((string) $r['campaign']) === mb_strtolower((string) $s->campaign)
                && ($r['ad'] === null || mb_strtolower((string) $r['ad']) === mb_strtolower((string) $s->ad))) {
                return $k;
            }
        }

        return null;
    }

    private function metrics(array $r): array
    {
        $r['revenue'] = round($r['revenue'], 2);
        $r['spend'] = round($r['spend'], 2);
        $r['cost_per_ticket'] = $r['spend'] > 0 && $r['tickets'] ? round($r['spend'] / $r['tickets'], 2) : null;
        $r['cpl'] = $r['spend'] > 0 && $r['leads'] ? round($r['spend'] / $r['leads'], 2) : null;
        $r['roas'] = $r['spend'] > 0 ? round($r['revenue'] / $r['spend'], 2) : null;
        $r['ctr'] = $r['impressions'] ? round($r['clicks'] / $r['impressions'] * 100, 2) : null;

        return $r;
    }
}
