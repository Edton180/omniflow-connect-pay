<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Indicadores de SST (exames, treinamentos, EPI, plano de ação, acidentes e absenteísmo) e o retrato
 * de saúde da população atendida (sexo e idade, resultado dos ASO, exames alterados e afastamentos
 * por capítulo da CID-10). Tudo calculado na hora a partir dos cadastros, por empresa ou de todas.
 */
class SstIndicators
{
    /** Capítulos da CID-10 (primeira letra e faixa numérica). */
    public const CID_CHAPTERS = [
        ['A00', 'B99', 'I', 'Doenças infecciosas e parasitárias'],
        ['C00', 'D48', 'II', 'Neoplasias'],
        ['D50', 'D89', 'III', 'Doenças do sangue e da imunidade'],
        ['E00', 'E90', 'IV', 'Doenças endócrinas, nutricionais e metabólicas'],
        ['F00', 'F99', 'V', 'Transtornos mentais e comportamentais'],
        ['G00', 'G99', 'VI', 'Doenças do sistema nervoso'],
        ['H00', 'H59', 'VII', 'Doenças do olho'],
        ['H60', 'H95', 'VIII', 'Doenças do ouvido'],
        ['I00', 'I99', 'IX', 'Doenças do aparelho circulatório'],
        ['J00', 'J99', 'X', 'Doenças do aparelho respiratório'],
        ['K00', 'K93', 'XI', 'Doenças do aparelho digestivo'],
        ['L00', 'L99', 'XII', 'Doenças da pele'],
        ['M00', 'M99', 'XIII', 'Doenças osteomusculares e do tecido conjuntivo'],
        ['N00', 'N99', 'XIV', 'Doenças do aparelho geniturinário'],
        ['O00', 'O99', 'XV', 'Gravidez, parto e puerpério'],
        ['P00', 'P96', 'XVI', 'Afecções perinatais'],
        ['Q00', 'Q99', 'XVII', 'Malformações congênitas'],
        ['R00', 'R99', 'XVIII', 'Sintomas e achados anormais'],
        ['S00', 'T98', 'XIX', 'Lesões, envenenamentos e causas externas'],
        ['V01', 'Y98', 'XX', 'Causas externas de morbidade'],
        ['Z00', 'Z99', 'XXI', 'Contatos com serviços de saúde'],
    ];

    public const AGE_BANDS = [[0, 24, 'até 24'], [25, 34, '25 a 34'], [35, 44, '35 a 44'], [45, 54, '45 a 54'], [55, 200, '55 ou mais']];

    /** Período: últimos N meses, do primeiro dia do mês mais antigo até hoje. */
    public static function period(int $months): array
    {
        $months = max(1, min(36, $months));
        $today = CarbonImmutable::today();

        return [$today->subMonthsNoOverflow($months - 1)->startOfMonth(), $today];
    }

    public static function indicators(string $tenantId, ?string $companyId, int $months = 12): array
    {
        [$from, $to] = self::period($months);
        $today = $to->toDateString();
        $q = fn (string $table, string $alias = '') => self::scope(DB::table($table.($alias ? " as $alias" : '')), $tenantId, $companyId, $alias ?: $table);
        $active = $q('sst_employees')->where('status', '!=', 'dismissed');
        $lives = (clone $active)->count();

        // Exames: o mais recente de cada funcionário e exame, só de quem está ativo
        $latest = $q('sst_employee_exams', 'x')->join('sst_employees as e', 'e.id', '=', 'x.employee_id')->where('e.status', '!=', 'dismissed')
            ->whereNotNull('x.next_due')
            ->whereRaw('x.performed_at = (select max(y.performed_at) from sst_employee_exams y where y.employee_id = x.employee_id and y.exam_id = x.exam_id)')
            ->get(['x.employee_id', 'x.next_due']);
        $overdueEmployees = $latest->filter(fn ($r) => $r->next_due < $today)->pluck('employee_id')->unique()->count();
        $exams = [
            'overdue' => $latest->filter(fn ($r) => $r->next_due < $today)->count(),
            'due_30' => $latest->filter(fn ($r) => $r->next_due >= $today && $r->next_due <= $to->addDays(30)->toDateString())->count(),
            'employees_overdue' => $overdueEmployees,
            'compliance' => $lives ? round(100 * ($lives - $overdueEmployees) / $lives, 1) : null,
            'performed' => $q('sst_employee_exams')->whereBetween('performed_at', [$from->toDateString(), $today])->count(),
            'scheduled' => $q('sst_exam_schedules')->where('status', 'scheduled')->where('scheduled_at', '>=', $to->startOfDay())->count(),
            'missed' => $q('sst_exam_schedules')->where('status', 'missed')->whereBetween('scheduled_at', [$from->startOfDay(), $to->endOfDay()])->count(),
        ];

        $asos = $q('sst_asos')->where('status', 'issued')->whereBetween('exam_date', [$from->toDateString(), $today])
            ->selectRaw('result, count(*) as n')->groupBy('result')->pluck('n', 'result')->map(fn ($n) => (int) $n)->all();

        // Treinamentos: certificado válido mais recente por funcionário e curso
        $certs = $q('sst_training_participants', 'p')->join('sst_trainings as t', 't.id', '=', 'p.training_id')
            ->join('sst_employees as e', 'e.id', '=', 'p.employee_id')->where('e.status', '!=', 'dismissed')
            ->whereNotNull('p.valid_until')->whereNotNull('t.course_id')
            ->selectRaw('p.employee_id, t.course_id, max(p.valid_until) as until')->groupBy('p.employee_id', 't.course_id')->get();
        $trainings = [
            'valid' => $certs->filter(fn ($c) => $c->until >= $today)->count(),
            'expired' => $certs->filter(fn ($c) => $c->until < $today)->count(),
            'due_30' => $certs->filter(fn ($c) => $c->until >= $today && $c->until <= $to->addDays(30)->toDateString())->count(),
            'done' => $q('sst_trainings')->where('status', 'done')->whereBetween('starts_at', [$from->startOfDay(), $to->endOfDay()])->count(),
        ];

        $ppe = [
            'delivered' => (int) $q('sst_ppe_deliveries')->whereBetween('delivered_at', [$from->startOfDay(), $to->endOfDay()])->sum('quantity'),
            'unsigned' => $q('sst_ppe_deliveries')->whereNull('signed_at')->whereNull('returned_at')->count(),
            'change_due' => $q('sst_ppe_deliveries')->whereNull('returned_at')->whereNotNull('next_change_on')->where('next_change_on', '<=', $today)->count(),
        ];

        $actions = [
            'open' => $q('sst_actions')->whereIn('status', ['pending', 'doing'])->count(),
            'late' => $q('sst_actions')->whereIn('status', ['pending', 'doing'])->whereNotNull('due_date')->where('due_date', '<', $today)->count(),
            'done' => $q('sst_actions')->where('status', 'done')->whereBetween('completed_at', [$from->startOfDay(), $to->endOfDay()])->count(),
        ];

        $accidents = $q('sst_accidents')->whereBetween('occurred_at', [$from->startOfDay(), $to->endOfDay()])
            ->selectRaw('kind, count(*) as n')->groupBy('kind')->pluck('n', 'kind')->map(fn ($n) => (int) $n)->all();

        // Absenteísmo: dias de afastamento dentro do período ÷ (vidas × dias do período)
        $leaves = $q('sst_leaves')->where('starts_on', '<=', $today)->where(fn ($w) => $w->whereNull('ends_on')->orWhere('ends_on', '>=', $from->toDateString()))
            ->get(['starts_on', 'ends_on', 'reason']);
        $lost = 0;
        foreach ($leaves as $l) {
            $lost += self::overlap($l->starts_on, $l->ends_on, $from, $to);
        }
        $days = $from->diffInDays($to) + 1;

        return [
            'from' => $from->toDateString(), 'to' => $today, 'lives' => $lives,
            'exams' => $exams, 'asos' => $asos, 'trainings' => $trainings, 'ppe' => $ppe, 'actions' => $actions,
            'accidents' => ['total' => array_sum($accidents), 'by_kind' => $accidents],
            'absence' => ['days' => $lost, 'rate' => $lives ? round(100 * $lost / ($lives * $days), 2) : null, 'active_now' => $leaves->filter(fn ($l) => ! $l->ends_on || $l->ends_on >= $today)->count()],
            'monthly' => self::monthly($q, $from, $to, $leaves),
        ];
    }

    public static function population(string $tenantId, ?string $companyId, int $months = 12): array
    {
        [$from, $to] = self::period($months);
        $q = fn (string $table, string $alias = '') => self::scope(DB::table($table.($alias ? " as $alias" : '')), $tenantId, $companyId, $alias ?: $table);

        $bands = [];
        foreach (self::AGE_BANDS as [, , $label]) {
            $bands[$label] = ['band' => $label, 'F' => 0, 'M' => 0, 'other' => 0];
        }
        $noBirth = 0;
        foreach ($q('sst_employees')->where('status', '!=', 'dismissed')->get(['birth_date', 'gender']) as $e) {
            if (! $e->birth_date) {
                $noBirth++;

                continue;
            }
            $age = CarbonImmutable::parse($e->birth_date)->diffInYears($to);
            foreach (self::AGE_BANDS as [$min, $max, $label]) {
                if ($age >= $min && $age <= $max) {
                    $bands[$label][in_array($e->gender, ['F', 'M'], true) ? $e->gender : 'other']++;
                }
            }
        }

        $altered = $q('sst_employee_exams', 'x')->join('sst_exams as ex', 'ex.id', '=', 'x.exam_id')
            ->whereBetween('x.performed_at', [$from->toDateString(), $to->toDateString()])
            ->selectRaw("ex.name as exam, count(*) as total, sum(case when x.result = 'alterado' then 1 else 0 end) as altered")
            ->groupBy('ex.name')->orderByDesc('altered')->limit(15)->get()
            ->map(fn ($r) => ['exam' => $r->exam, 'total' => (int) $r->total, 'altered' => (int) $r->altered])->all();

        $chapters = [];
        $sectors = [];
        $leaves = $q('sst_leaves', 'l')->leftJoin('sst_employees as e', 'e.id', '=', 'l.employee_id')->leftJoin('sst_sectors as s', 's.id', '=', 'e.sector_id')
            ->where('l.starts_on', '<=', $to->toDateString())->where(fn ($w) => $w->whereNull('l.ends_on')->orWhere('l.ends_on', '>=', $from->toDateString()))
            ->get(['l.cid', 'l.starts_on', 'l.ends_on', 's.name as sector']);
        foreach ($leaves as $l) {
            $d = self::overlap($l->starts_on, $l->ends_on, $from, $to);
            $ch = self::chapter($l->cid);
            $key = $ch ? $ch[0] : '—';
            $chapters[$key] ??= ['chapter' => $key, 'name' => $ch ? $ch[1] : 'Sem CID informado', 'leaves' => 0, 'days' => 0];
            $chapters[$key]['leaves']++;
            $chapters[$key]['days'] += $d;
            $s = $l->sector ?: 'Sem setor';
            $sectors[$s] ??= ['sector' => $s, 'leaves' => 0, 'days' => 0];
            $sectors[$s]['leaves']++;
            $sectors[$s]['days'] += $d;
        }
        $byDays = fn ($a, $b) => $b['days'] <=> $a['days'];
        usort($chapters, $byDays);
        usort($sectors, $byDays);

        return [
            'from' => $from->toDateString(), 'to' => $to->toDateString(),
            'ages' => array_values($bands), 'no_birth_date' => $noBirth,
            'asos' => $q('sst_asos')->where('status', 'issued')->whereBetween('exam_date', [$from->toDateString(), $to->toDateString()])
                ->selectRaw('kind, result, count(*) as n')->groupBy('kind', 'result')->get()->map(fn ($r) => ['kind' => $r->kind, 'result' => $r->result, 'n' => (int) $r->n])->all(),
            'altered' => $altered, 'cid_chapters' => array_values($chapters), 'sectors' => array_slice(array_values($sectors), 0, 10),
        ];
    }

    /** ['V', 'Transtornos mentais e comportamentais'] ou null. */
    public static function chapter(?string $cid): ?array
    {
        $c = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $cid));
        if (! preg_match('/^([A-Z])(\d{2})/', $c, $m)) {
            return null;
        }
        $code = $m[1].$m[2];
        foreach (self::CID_CHAPTERS as [$a, $b, $roman, $name]) {
            if (strcmp($code, $a) >= 0 && strcmp($code, $b) <= 0) {
                return [$roman, $name];
            }
        }

        return null;
    }

    private static function monthly(\Closure $q, CarbonImmutable $from, CarbonImmutable $to, $leaves): array
    {
        $out = [];
        for ($m = $from; $m <= $to; $m = $m->addMonthNoOverflow()) {
            $a = $m->startOfMonth();
            $b = $m->endOfMonth()->min($to);
            $out[] = [
                'month' => $a->format('Y-m'),
                'exams' => $q('sst_employee_exams')->whereBetween('performed_at', [$a->toDateString(), $b->toDateString()])->count(),
                'asos' => $q('sst_asos')->where('status', 'issued')->whereBetween('exam_date', [$a->toDateString(), $b->toDateString()])->count(),
                'accidents' => $q('sst_accidents')->whereBetween('occurred_at', [$a->startOfDay(), $b->endOfDay()])->count(),
                'leave_days' => array_sum(array_map(fn ($l) => self::overlap($l->starts_on, $l->ends_on, $a, $b), $leaves->all())),
            ];
        }

        return $out;
    }

    private static function overlap(?string $start, ?string $end, CarbonImmutable $from, CarbonImmutable $to): int
    {
        if (! $start) {
            return 0;
        }
        $s = CarbonImmutable::parse($start)->max($from);
        $e = ($end ? CarbonImmutable::parse($end) : $to)->min($to);

        return $e < $s ? 0 : (int) $s->diffInDays($e) + 1;
    }

    private static function scope(Builder $q, string $tenantId, ?string $companyId, string $alias): Builder
    {
        $q->where("$alias.tenant_id", $tenantId);
        if ($companyId) {
            $q->where("$alias.company_id", $companyId);
        }

        return $q;
    }
}
