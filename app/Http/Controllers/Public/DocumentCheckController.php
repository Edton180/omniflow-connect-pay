<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * Conferência pública de documentos de SST (/validar/{código}): certificado de treinamento, ASO ou
 * programa/laudo emitido. Devolve só o necessário para confirmar o documento (CPF mascarado).
 */
class DocumentCheckController extends Controller
{
    private const KINDS = [
        'pgr' => 'PGR', 'pgrtr' => 'PGRTR', 'pae' => 'Plano de Atendimento a Emergências', 'pcmso' => 'PCMSO',
        'ltcat' => 'LTCAT', 'ltip' => 'Laudo de insalubridade e periculosidade', 'aep' => 'Avaliação Ergonômica Preliminar',
        'aet' => 'Análise Ergonômica do Trabalho', 'ppr' => 'Programa de Proteção Respiratória', 'pca' => 'Programa de Conservação Auditiva',
    ];

    private const ASO = ['admissional' => 'admissional', 'periodico' => 'periódico', 'retorno' => 'de retorno ao trabalho', 'mudanca' => 'de mudança de risco', 'demissional' => 'demissional', 'monitoracao' => 'de monitoração pontual'];

    private const RESULT = ['apto' => 'Apto', 'apto_restricao' => 'Apto com restrição', 'inapto' => 'Inapto'];

    public function show(string $code): JsonResponse
    {
        $code = strtoupper($code);
        $p = DB::table('sst_training_participants as p')
            ->join('sst_trainings as t', 't.id', '=', 'p.training_id')
            ->join('sst_employees as e', 'e.id', '=', 'p.employee_id')
            ->join('sst_companies as c', 'c.id', '=', 'p.company_id')
            ->leftJoin('sst_courses as k', 'k.id', '=', 't.course_id')
            ->join('tenants as n', 'n.id', '=', 'p.tenant_id')
            ->where('p.cert_code', $code)
            ->first(['e.name as person', 'e.cpf', 'c.name as company', 'c.trade_name', 't.kind', 't.title', 't.starts_at', 't.ends_at',
                't.instructor_name', 'k.name as course', 'k.nr', 'k.hours', 'p.cert_issued_at', 'p.valid_until', 'n.name as issuer']);
        if ($p) {
            return response()->json([
                'type' => 'certificate', 'code' => $code, 'issuer' => $p->issuer,
                'title' => $p->kind === 'event' ? $p->title : $p->course, 'nr' => $p->nr, 'hours' => $p->hours !== null ? (float) $p->hours : null,
                'person' => $p->person, 'cpf' => self::mask($p->cpf), 'company' => $p->trade_name ?: $p->company,
                'starts_at' => $p->starts_at, 'ends_at' => $p->ends_at, 'instructor' => $p->instructor_name,
                'issued_at' => $p->cert_issued_at, 'valid_until' => $p->valid_until,
                'expired' => $p->valid_until !== null && $p->valid_until < now()->toDateString(),
            ]);
        }
        $a = DB::table('sst_asos as a')
            ->join('sst_employees as e', 'e.id', '=', 'a.employee_id')
            ->join('sst_companies as c', 'c.id', '=', 'a.company_id')
            ->join('tenants as n', 'n.id', '=', 'a.tenant_id')
            ->where('a.auth_code', $code)->where('a.status', 'issued')
            ->first(['a.kind', 'a.exam_date', 'a.result', 'a.issued_at', 'e.name as person', 'e.cpf', 'c.name as company', 'c.trade_name', 'n.name as issuer']);
        if ($a) {
            return response()->json([
                'type' => 'aso', 'code' => $code, 'issuer' => $a->issuer, 'title' => 'ASO '.(self::ASO[$a->kind] ?? $a->kind),
                'person' => $a->person, 'cpf' => self::mask($a->cpf), 'company' => $a->trade_name ?: $a->company,
                'exam_date' => $a->exam_date, 'result' => self::RESULT[$a->result] ?? null, 'issued_at' => $a->issued_at, 'valid_until' => null, 'expired' => false,
            ]);
        }
        $d = DB::table('sst_programs as d')->join('sst_companies as c', 'c.id', '=', 'd.company_id')->join('tenants as n', 'n.id', '=', 'd.tenant_id')
            ->where('d.auth_code', $code)->whereIn('d.status', ['issued', 'expired'])
            ->first(['d.kind', 'd.title', 'd.issued_at', 'd.valid_until', 'c.name as company', 'c.trade_name', 'n.name as issuer']);
        abort_unless($d, 404, 'Documento não encontrado.');

        return response()->json([
            'type' => 'program', 'code' => $code, 'issuer' => $d->issuer, 'title' => $d->title ?: (self::KINDS[$d->kind] ?? strtoupper($d->kind)),
            'kind' => self::KINDS[$d->kind] ?? strtoupper($d->kind), 'company' => $d->trade_name ?: $d->company,
            'issued_at' => $d->issued_at, 'valid_until' => $d->valid_until,
            'expired' => $d->valid_until !== null && $d->valid_until < now()->toDateString(),
        ]);
    }

    private static function mask(?string $cpf): ?string
    {
        $d = preg_replace('/\D/', '', (string) $cpf);

        return strlen($d) === 11 ? '***.'.substr($d, 3, 3).'.'.substr($d, 6, 3).'-**' : null;
    }
}
