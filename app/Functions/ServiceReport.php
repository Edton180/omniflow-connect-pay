<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Channels\MetaCosts;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * service-report {tenantId, days?=30, tz?}: indicadores do atendimento no período.
 *  - capacity: atendimentos novos x encerrados por dia (a fila cresce quando entram mais do que saem)
 *  - totals:   tempo até a primeira resposta do atendente e duração, pela mediana (um atendimento
 *              esquecido aberto não distorce o número, como acontece com a média)
 *  - queues / agents: qualidade por equipe e por atendente (volume, medianas e CSAT)
 *  - waba:     consumo do WhatsApp oficial por categoria, número, equipe e autor, com o custo estimado
 */
class ServiceReport extends ServerFunction
{
    /** Atendimentos lidos para as medianas (os mais recentes do período). */
    private const MAX_TICKETS = 20000;

    private const HAPPY = '((COALESCE(e.scale, 5) = 5 AND e.score >= 4) OR (e.scale = 3 AND e.score = 3) OR (e.scale = 10 AND e.score >= 9))';

    public function __construct(private readonly MetaCosts $costs) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenantId');
        if ($tenant === '' || ! $viewer->isAdminOf($tenant)) {
            $this->fail('Sem acesso a estes números.', 403);
        }
        $days = max(1, min(365, (int) $request->input('days', 30)));
        $tz = in_array($request->input('tz'), timezone_identifiers_list(), true) ? $request->input('tz') : 'America/Sao_Paulo';
        $today = CarbonImmutable::now($tz)->startOfDay();
        $fromLocal = $today->subDays($days - 1);
        $from = $fromLocal->utc()->format('Y-m-d H:i:s');
        $offset = $today->format('P');

        return [
            'success' => true,
            'days' => $days,
            'capacity' => $this->capacity($tenant, $from, $fromLocal, $days, $offset),
        ] + $this->quality($tenant, $from) + ['waba' => $this->waba($tenant, $from)];
    }

    private function capacity(string $tenant, string $from, CarbonImmutable $fromLocal, int $days, string $offset): array
    {
        $count = fn (string $col) => DB::table('tickets')->where('tenant_id', $tenant)->where($col, '>=', $from)
            ->selectRaw("DATE(CONVERT_TZ($col, '+00:00', '$offset')) as d, COUNT(*) as n")->groupBy('d')->pluck('n', 'd');
        $opened = $count('created_at');
        $closed = $count('closed_at');
        $out = [];
        for ($i = 0; $i < $days; $i++) {
            $d = $fromLocal->addDays($i)->format('Y-m-d');
            $out[] = ['date' => $d, 'opened' => (int) ($opened[$d] ?? 0), 'closed' => (int) ($closed[$d] ?? 0)];
        }

        return $out;
    }

    /** Medianas e CSAT no total, por equipe e por atendente, dos atendimentos abertos no período. */
    private function quality(string $tenant, string $from): array
    {
        $firstReply = DB::table('messages')->where('is_from_contact', false)->whereNotNull('sender_id')
            ->where(fn ($q) => $q->whereNull('is_private')->orWhere('is_private', false))
            ->groupBy('ticket_id')->selectRaw('ticket_id, MIN(created_at) as at');
        $tickets = DB::table('tickets as t')->where('t.tenant_id', $tenant)->where('t.created_at', '>=', $from)
            ->leftJoinSub($firstReply, 'r', 'r.ticket_id', '=', 't.id')
            ->orderByDesc('t.created_at')->limit(self::MAX_TICKETS)
            ->get(['t.id', 't.queue_id', 't.assigned_to', 't.status', 't.created_at', 't.closed_at', 'r.at as replied_at']);

        $csat = DB::table('evaluations as e')->where('e.tenant_id', $tenant)->where('e.created_at', '>=', $from)
            ->selectRaw('e.queue_id, e.agent_id, COUNT(*) as n, SUM(CASE WHEN '.self::HAPPY.' THEN 1 ELSE 0 END) as happy')
            ->groupBy('e.queue_id', 'e.agent_id')->get();

        $secs = fn (?string $a, ?string $b) => $a && $b ? max(0, strtotime($b) - strtotime($a)) : null;
        $groups = ['total' => ['' => []], 'queues' => [], 'agents' => []];
        foreach ($tickets as $t) {
            $row = ['wait' => $secs($t->created_at, $t->replied_at), 'duration' => $t->closed_at ? $secs($t->created_at, $t->closed_at) : null, 'closed' => $t->status === 'closed'];
            $groups['total'][''][] = $row;
            $groups['queues'][$t->queue_id ?? ''][] = $row;
            $groups['agents'][$t->assigned_to ?? ''][] = $row;
        }
        $happy = ['total' => ['' => [0, 0]], 'queues' => [], 'agents' => []];
        foreach ($csat as $c) {
            foreach (['total' => '', 'queues' => $c->queue_id ?? '', 'agents' => $c->agent_id ?? ''] as $g => $key) {
                $happy[$g][$key][0] = ($happy[$g][$key][0] ?? 0) + (int) $c->happy;
                $happy[$g][$key][1] = ($happy[$g][$key][1] ?? 0) + (int) $c->n;
            }
        }

        $names = [
            'queues' => DB::table('queues')->where('tenant_id', $tenant)->pluck('name', 'id'),
            'agents' => DB::table('profiles')->whereIn('id', array_filter(array_keys($groups['agents'] + $happy['agents'])))->pluck('full_name', 'id'),
        ];
        $summary = function (array $rows, array $h) {
            $waits = array_values(array_filter(array_column($rows, 'wait'), fn ($v) => $v !== null));
            $durations = array_values(array_filter(array_column($rows, 'duration'), fn ($v) => $v !== null));

            return [
                'tickets' => count($rows),
                'closed' => count(array_filter($rows, fn ($r) => $r['closed'])),
                'answered' => count($waits),
                'median_wait' => self::median($waits),
                'median_duration' => self::median($durations),
                'csat' => ($h[1] ?? 0) ? round($h[0] / $h[1] * 100, 1) : null,
                'evaluations' => (int) ($h[1] ?? 0),
            ];
        };
        $list = function (string $g) use ($groups, $happy, $names, $summary) {
            $out = [];
            foreach (array_unique(array_merge(array_keys($groups[$g]), array_keys($happy[$g]))) as $key) {
                $out[] = ['id' => $key === '' ? null : $key, 'name' => $key === '' ? null : ($names[$g][$key] ?? null)]
                    + $summary($groups[$g][$key] ?? [], $happy[$g][$key] ?? [0, 0]);
            }
            usort($out, fn ($a, $b) => $b['tickets'] <=> $a['tickets']);

            return $out;
        };

        return [
            'totals' => $summary($groups['total'][''], $happy['total'][''] ?? [0, 0]) + ['truncated' => $tickets->count() >= self::MAX_TICKETS],
            'queues' => $list('queues'),
            'agents' => $list('agents'),
        ];
    }

    public static function median(array $values): ?int
    {
        if (! $values) {
            return null;
        }
        sort($values);
        $n = count($values);
        $mid = intdiv($n, 2);

        return (int) round($n % 2 ? $values[$mid] : ($values[$mid - 1] + $values[$mid]) / 2);
    }

    /** Mensagens cobradas do WhatsApp oficial: quem mandou (atendente ou automático) e de qual equipe. */
    private function waba(string $tenant, string $from): array
    {
        $rows = DB::table('waba_message_costs as w')->where('w.tenant_id', $tenant)->where('w.created_at', '>=', $from)
            ->leftJoin('messages as m', 'm.external_message_id', '=', 'w.external_message_id')
            ->leftJoin('tickets as t', 't.id', '=', 'm.ticket_id')
            ->groupBy('w.channel_id', 'w.category', 't.queue_id', 'm.sender_id')
            ->selectRaw('w.channel_id, w.category, t.queue_id, m.sender_id, COUNT(*) as messages, SUM(CASE WHEN w.billable THEN 1 ELSE 0 END) as billable')
            ->get();
        $channels = DB::table('channels')->where('tenant_id', $tenant)->get(['id', 'name', 'type', 'tenant_id', 'config'])->keyBy('id');
        $prices = [];
        $currency = null;
        foreach ($rows->pluck('channel_id')->unique() as $id) {
            $settings = $this->costs->settings(['id' => $id]);
            $prices[$id] = $settings['prices'];
            $currency ??= $settings['currency'];
        }
        $queueNames = DB::table('queues')->where('tenant_id', $tenant)->pluck('name', 'id');
        $authorNames = DB::table('profiles')->whereIn('id', $rows->pluck('sender_id')->filter()->unique())->pluck('full_name', 'id');

        $dims = ['categories' => [], 'channels' => [], 'queues' => [], 'authors' => []];
        $total = ['messages' => 0, 'billable' => 0, 'cost' => 0.0];
        foreach ($rows as $r) {
            $cost = (int) $r->billable * (float) ($prices[$r->channel_id][$r->category] ?? 0);
            $keys = [
                'categories' => [$r->category, MetaCosts::CATEGORY_LABELS[$r->category] ?? ucfirst(str_replace('_', ' ', (string) $r->category))],
                'channels' => [$r->channel_id, $channels[$r->channel_id]->name ?? null],
                'queues' => [$r->queue_id, $r->queue_id ? ($queueNames[$r->queue_id] ?? null) : null],
                'authors' => [$r->sender_id, $r->sender_id ? ($authorNames[$r->sender_id] ?? null) : null],
            ];
            foreach ($keys as $dim => [$id, $name]) {
                $k = (string) $id;
                $dims[$dim][$k] ??= ['id' => $id, 'name' => $name, 'messages' => 0, 'billable' => 0, 'cost' => 0.0];
                $dims[$dim][$k]['messages'] += (int) $r->messages;
                $dims[$dim][$k]['billable'] += (int) $r->billable;
                $dims[$dim][$k]['cost'] += $cost;
            }
            $total['messages'] += (int) $r->messages;
            $total['billable'] += (int) $r->billable;
            $total['cost'] += $cost;
        }
        foreach ($dims as $dim => $list) {
            $list = array_values(array_map(fn ($x) => ['cost' => round($x['cost'], 2)] + $x, $list));
            usort($list, fn ($a, $b) => [$b['messages'], $b['cost']] <=> [$a['messages'], $a['cost']]);
            $dims[$dim] = $list;
        }

        return ['currency' => $currency ?? 'USD', 'total' => ['cost' => round($total['cost'], 2)] + $total] + $dims;
    }
}
