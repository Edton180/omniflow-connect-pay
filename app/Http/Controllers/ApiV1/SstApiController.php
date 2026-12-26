<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\ApiV1;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstEmployeeImport;
use App\Services\Sst\SstPlan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * API v1 de Segurança do Trabalho para ERP e folha de pagamento (token da empresa em Authorization: Bearer).
 * Leitura de empresas, funcionários, ASO, exames e afastamentos; envio de funcionários (um, uma lista ou um
 * arquivo) pela pasta de importação. Só responde se o plano da clínica tem o módulo de Segurança do Trabalho.
 */
class SstApiController extends Controller
{
    private function tenant(Request $r): string
    {
        $tenant = (string) $r->attributes->get('tenant_id');
        abort_unless(SstPlan::enabled($tenant), 403, 'O plano desta empresa não inclui o módulo de Segurança do Trabalho.');

        return $tenant;
    }

    private function company(string $tenant, ?string $id): object
    {
        $c = $id && preg_match('/^[0-9a-f-]{36}$/i', $id) ? DB::table('sst_companies')->where('tenant_id', $tenant)->where('id', $id)->first(['id', 'name']) : null;
        abort_unless($c, 404, 'Empresa atendida não encontrada (empresa_id).');

        return $c;
    }

    /** Período "desde" (aaaa-mm-dd), no máximo 2 anos para trás; padrão 30 dias. */
    private function since(Request $r): string
    {
        $d = SstEmployeeImport::date($r->query('desde'));

        return max($d ?? now()->subDays(30)->toDateString(), now()->subYears(2)->toDateString());
    }

    private function page(Request $r, $q, array $cols): JsonResponse
    {
        $per = min(500, max(1, (int) $r->query('por_pagina', 100)));
        $page = max(1, (int) $r->query('pagina', 1));
        $total = (clone $q)->count();

        return response()->json(['data' => $q->forPage($page, $per)->get($cols), 'meta' => ['pagina' => $page, 'por_pagina' => $per, 'total' => $total]]);
    }

    /** GET /api/v1/sst/empresas */
    public function companies(Request $r): JsonResponse
    {
        $q = DB::table('sst_companies')->where('tenant_id', $this->tenant($r))->orderBy('name');

        return $this->page($r, $q, ['id', 'name', 'trade_name', 'doc_type', 'document', 'cnae', 'risk_grade', 'city', 'state', 'is_active']);
    }

    /** GET /api/v1/sst/funcionarios?empresa_id=&cpf=&situacao= */
    public function employees(Request $r): JsonResponse
    {
        $tenant = $this->tenant($r);
        $q = DB::table('sst_employees as e')->leftJoin('sst_sectors as s', 's.id', '=', 'e.sector_id')->leftJoin('sst_roles as k', 'k.id', '=', 'e.role_id')
            ->leftJoin('sst_units as u', 'u.id', '=', 'e.unit_id')->where('e.tenant_id', $tenant)
            ->when($r->query('empresa_id'), fn ($w, $v) => $w->where('e.company_id', $this->company($tenant, (string) $v)->id))
            ->when($r->query('cpf'), fn ($w, $v) => $w->where('e.cpf', preg_replace('/\D/', '', (string) $v)))
            ->when(in_array($r->query('situacao'), ['active', 'away', 'dismissed'], true), fn ($w) => $w->where('e.status', $r->query('situacao')))
            ->orderBy('e.name');

        return $this->page($r, $q, ['e.id', 'e.company_id', 'e.name', 'e.cpf', 'e.registration', 'e.birth_date', 'e.gender', 'e.admission_date', 'e.dismissal_date', 'e.status',
            'e.esocial_category', 'u.name as unit', 's.name as sector', 'k.name as role', 'k.cbo', 'e.updated_at']);
    }

    /**
     * POST /api/v1/sst/funcionarios {empresa_id, funcionarios: [{nome, cpf, admissao, setor, cargo, ...}]}
     * ou multipart com o campo arquivo (CSV, XLSX ou XML do eSocial). CPF já cadastrado é atualizado.
     */
    public function import(Request $r): JsonResponse
    {
        $tenant = $this->tenant($r);
        $company = $this->company($tenant, (string) $r->input('empresa_id'));
        try {
            if ($r->hasFile('arquivo')) {
                $file = $r->file('arquivo');
                abort_unless($file->isValid() && $file->getSize() <= SstEmployeeImport::MAX_BYTES, 422, 'Arquivo inválido ou maior que 10 MB.');
                $contents = (string) file_get_contents($file->getRealPath());
                $name = $file->getClientOriginalName() ?: 'arquivo';
                [$format, $rows] = SstEmployeeImport::parse($contents, $name);
            } else {
                $list = $r->input('funcionarios');
                abort_unless(is_array($list) && array_is_list($list), 422, 'Mande a lista em funcionarios ou o arquivo em arquivo.');
                [$format, $rows] = SstEmployeeImport::parse((string) json_encode($list), 'api.json');
                [$contents, $name] = [null, 'API ('.count($rows).' funcionário'.(count($rows) === 1 ? '' : 's').')'];
            }
            $res = SstEmployeeImport::run($tenant, $company->id, $rows, ['source' => 'api', 'file_name' => $name, 'format' => $format, 'contents' => $contents,
                'token_id' => (string) $r->attributes->get('api_token_id')]);
        } catch (DataException $e) {
            return response()->json(['error' => $e->getMessage()], $e->status);
        }

        return response()->json(['data' => $res], $res['status'] === 'error' ? 422 : 200);
    }

    /** GET /api/v1/sst/asos?desde=&empresa_id= : ASO emitidos (para a folha e o eSocial S-2220). */
    public function asos(Request $r): JsonResponse
    {
        $tenant = $this->tenant($r);
        $q = DB::table('sst_asos as a')->join('sst_employees as e', 'e.id', '=', 'a.employee_id')->where('a.tenant_id', $tenant)->where('a.status', 'issued')
            ->where('a.exam_date', '>=', $this->since($r))
            ->when($r->query('empresa_id'), fn ($w, $v) => $w->where('a.company_id', $this->company($tenant, (string) $v)->id))
            ->orderBy('a.exam_date');

        return $this->page($r, $q, ['a.id', 'a.company_id', 'a.employee_id', 'e.cpf', 'e.name', 'e.registration', 'a.kind', 'a.exam_date', 'a.result', 'a.restrictions', 'a.auth_code', 'a.issued_at']);
    }

    /** GET /api/v1/sst/exames?desde=&empresa_id= : exames feitos, com a próxima data. */
    public function exams(Request $r): JsonResponse
    {
        $tenant = $this->tenant($r);
        $q = DB::table('sst_employee_exams as x')->join('sst_employees as e', 'e.id', '=', 'x.employee_id')->join('sst_exams as k', 'k.id', '=', 'x.exam_id')
            ->where('x.tenant_id', $tenant)->where('x.performed_at', '>=', $this->since($r))
            ->when($r->query('empresa_id'), fn ($w, $v) => $w->where('x.company_id', $this->company($tenant, (string) $v)->id))
            ->orderBy('x.performed_at');

        return $this->page($r, $q, ['x.id', 'x.company_id', 'x.employee_id', 'e.cpf', 'e.name', 'k.name as exam', 'x.performed_at', 'x.result', 'x.next_due', 'x.aso_id']);
    }

    /** GET /api/v1/sst/afastamentos?desde=&empresa_id= : para o lançamento na folha. */
    public function leaves(Request $r): JsonResponse
    {
        $tenant = $this->tenant($r);
        $since = $this->since($r);
        $q = DB::table('sst_leaves as l')->join('sst_employees as e', 'e.id', '=', 'l.employee_id')->where('l.tenant_id', $tenant)
            ->where(fn ($w) => $w->where('l.starts_on', '>=', $since)->orWhereNull('l.ends_on')->orWhere('l.ends_on', '>=', $since))
            ->when($r->query('empresa_id'), fn ($w, $v) => $w->where('l.company_id', $this->company($tenant, (string) $v)->id))
            ->orderBy('l.starts_on');

        return $this->page($r, $q, ['l.id', 'l.company_id', 'l.employee_id', 'e.cpf', 'e.name', 'e.registration', 'l.reason', 'l.cid', 'l.starts_on', 'l.ends_on', 'l.days']);
    }
}
