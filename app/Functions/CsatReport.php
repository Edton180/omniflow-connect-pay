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
 * csat-report {tenantId, days?=30, tz?}: CSAT geral (% de satisfeitos), média de 0 a 5, taxa de
 * resposta, evolução por mês (12 meses), por equipe, por atendente, por canal e os últimos
 * comentários. Notas de escalas diferentes (3, 5 e 0–10) entram pela regra de "satisfeito" de cada uma.
 */
class CsatReport extends ServerFunction
{
    /** Satisfeito / insatisfeito em SQL, igual a EvaluationService::satisfied. */
    private const HAPPY = '((COALESCE(e.scale, 5) = 5 AND e.score >= 4) OR (e.scale = 3 AND e.score = 3) OR (e.scale = 10 AND e.score >= 9))';

    private const UNHAPPY = '((COALESCE(e.scale, 5) = 5 AND e.score <= 2) OR (e.scale = 3 AND e.score = 1) OR (e.scale = 10 AND e.score <= 6))';

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenantId');
        if ($tenant === '' || ! $viewer->isAdminOf($tenant)) {
            $this->fail('Sem acesso a estes números.', 403);
        }
        $days = max(1, min(365, (int) $request->input('days', 30)));
        $tz = in_array($request->input('tz'), timezone_identifiers_list(), true) ? $request->input('tz') : 'America/Sao_Paulo';
        $now = CarbonImmutable::now($tz);
        $from = $now->startOfDay()->subDays($days - 1)->utc()->format('Y-m-d H:i:s');
        $offset = $now->format('P');

        $stats = 'COUNT(*) as responses, SUM(CASE WHEN '.self::HAPPY.' THEN 1 ELSE 0 END) as happy, SUM(CASE WHEN '.self::UNHAPPY.' THEN 1 ELSE 0 END) as unhappy, AVG(e.score * 5 / COALESCE(e.scale, 5)) as avg5';
        $base = fn () => DB::table('evaluations as e')->where('e.tenant_id', $tenant)->where('e.created_at', '>=', $from);
        $row = fn ($r) => [
            'responses' => (int) $r->responses,
            'csat' => $r->responses ? round($r->happy / $r->responses * 100, 1) : null,
            'unhappy' => (int) $r->unhappy,
            'neutral' => (int) $r->responses - (int) $r->happy - (int) $r->unhappy,
            'happy' => (int) $r->happy,
            'average' => $r->avg5 !== null ? round((float) $r->avg5, 2) : null,
        ];

        $total = $row($base()->selectRaw($stats)->first());
        $sent = DB::table('tickets')->where('tenant_id', $tenant)->where('csat_sent_at', '>=', $from)->count();
        $group = function (string $col, string $table, string $label) use ($base, $stats, $row) {
            return $base()->leftJoin("$table as x", 'x.id', '=', "e.$col")->groupBy("e.$col", "x.$label")
                ->selectRaw("e.$col as id, x.$label as name, $stats")->orderByDesc('responses')->get()
                ->map(fn ($r) => ['id' => $r->id, 'name' => $r->name] + $row($r))->all();
        };

        $yearFrom = $now->startOfMonth()->subMonths(11)->utc()->format('Y-m-d H:i:s');
        $monthly = DB::table('evaluations as e')->where('e.tenant_id', $tenant)->where('e.created_at', '>=', $yearFrom)
            ->selectRaw("DATE_FORMAT(CONVERT_TZ(e.created_at, '+00:00', '$offset'), '%Y-%m') as month, $stats")
            ->groupBy('month')->orderBy('month')->get()->keyBy('month');
        $months = [];
        for ($i = 11; $i >= 0; $i--) {
            $m = $now->startOfMonth()->subMonths($i)->format('Y-m');
            $months[] = ['month' => $m] + ($monthly->has($m) ? $row($monthly[$m]) : ['responses' => 0, 'csat' => null, 'unhappy' => 0, 'neutral' => 0, 'happy' => 0, 'average' => null]);
        }

        $comments = $base()->whereNotNull('e.feedback')->where('e.feedback', '!=', '')
            ->leftJoin('contacts as c', 'c.id', '=', 'e.contact_id')->leftJoin('profiles as p', 'p.id', '=', 'e.agent_id')
            ->orderByDesc('e.created_at')->limit(20)
            ->get(['e.ticket_id', 'e.score', 'e.scale', 'e.feedback', 'e.created_at', 'c.name as contact', 'p.full_name as agent'])
            ->map(fn ($r) => ['ticket_id' => $r->ticket_id, 'score' => (int) $r->score, 'scale' => (int) ($r->scale ?: 5), 'feedback' => $r->feedback,
                'created_at' => $r->created_at, 'contact' => $r->contact, 'agent' => $r->agent])->all();

        return [
            'success' => true,
            'days' => $days,
            'total' => $total + ['sent' => $sent, 'response_rate' => $sent ? round(min(100, $total['responses'] / $sent * 100), 1) : null],
            'months' => $months,
            'queues' => $group('queue_id', 'queues', 'name'),
            'agents' => $group('agent_id', 'profiles', 'full_name'),
            'channels' => $group('channel_id', 'channels', 'name'),
            'comments' => $comments,
        ];
    }
}
