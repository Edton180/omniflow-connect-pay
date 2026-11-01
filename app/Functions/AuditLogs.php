<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * audit-logs: consulta da auditoria com filtros, paginação, resumo e exportação.
 *  {action: list, page, per_page, tenant_id?, user_id?, action_filter?, entity?, from?, to?, q?}
 *  {action: export, ...mesmos filtros} → CSV (até 50 mil linhas)
 *  {action: options} → usuários, entidades e ações existentes (para os filtros)
 * Super admin vê tudo; administrador da empresa vê só a própria empresa.
 */
class AuditLogs extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $tenants = $viewer->isSuperAdmin ? null : $viewer->adminTenantIds;
        if ($tenants !== null && ! $tenants) {
            $this->fail('Só administradores veem a auditoria.', 403);
        }
        $base = function () use ($request, $tenants): Builder {
            $q = DB::table('audit_logs as a');
            if ($tenants !== null) {
                $q->whereIn('a.tenant_id', $tenants);
            } elseif ($t = $request->input('tenant_id')) {
                $t === 'system' ? $q->whereNull('a.tenant_id') : $q->where('a.tenant_id', $t);
            }
            if ($u = $request->input('user_id')) {
                $q->where('a.user_id', $u);
            }
            if ($a = $request->input('action_filter')) {
                str_ends_with($a, '.*') ? $q->where('a.action', 'like', substr($a, 0, -1).'%') : $q->where('a.action', $a);
            }
            if ($e = $request->input('entity')) {
                $q->where('a.entity_type', $e);
            }
            if ($from = $request->input('from')) {
                $q->where('a.created_at', '>=', date('Y-m-d 00:00:00', strtotime((string) $from)));
            }
            if ($to = $request->input('to')) {
                $q->where('a.created_at', '<=', date('Y-m-d 23:59:59', strtotime((string) $to)));
            }
            if ($s = trim((string) $request->input('q'))) {
                $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $s).'%';
                $q->where(fn ($w) => $w->where('a.new_data', 'like', $like)->orWhere('a.old_data', 'like', $like)
                    ->orWhere('a.ip_address', 'like', $like)->orWhere('a.entity_id', $s)->orWhere('a.action', 'like', $like));
            }

            return $q;
        };
        $select = fn (Builder $q) => $q->leftJoin('profiles as p', 'p.id', '=', 'a.user_id')
            ->leftJoin('users as u', 'u.id', '=', 'a.user_id')
            ->leftJoin('tenants as t', 't.id', '=', 'a.tenant_id')
            ->select('a.*', DB::raw('COALESCE(p.full_name, u.name) as user_name'), 'u.email as user_email', 't.name as tenant_name')
            ->orderByDesc('a.created_at');

        switch ((string) $request->input('action', 'list')) {
            case 'options':
                $q = $base();

                return [
                    'success' => true,
                    'entities' => (clone $q)->distinct()->orderBy('a.entity_type')->pluck('a.entity_type')->filter()->values(),
                    'actions' => (clone $q)->distinct()->orderBy('a.action')->pluck('a.action')->filter()->values(),
                    'users' => (clone $q)->join('profiles as p', 'p.id', '=', 'a.user_id')->distinct()->orderBy('p.full_name')->get(['p.id', 'p.full_name as name']),
                ];
            case 'export':
                $rows = $select($base())->limit(50000)->get();
                $out = fopen('php://temp', 'w+');
                fwrite($out, "\xEF\xBB\xBF");
                fputcsv($out, ['Data (UTC)', 'Usuário', 'E-mail', 'Empresa', 'Ação', 'Entidade', 'ID', 'IP', 'Antes', 'Depois'], ';');
                foreach ($rows as $r) {
                    fputcsv($out, [$r->created_at, $r->user_name, $r->user_email, $r->tenant_name, $r->action, $r->entity_type, $r->entity_id, $r->ip_address, $r->old_data, $r->new_data], ';');
                }
                rewind($out);
                $csv = stream_get_contents($out);
                fclose($out);
                \App\Support\Audit::log('audit.exported', ['rows' => count($rows)], 'audit');

                return ['success' => true, 'filename' => 'auditoria-'.date('Ymd-His').'.csv', 'csv' => $csv, 'rows' => count($rows)];
            default:
                $per = max(10, min(200, (int) $request->input('per_page', 50)));
                $page = max(1, (int) $request->input('page', 1));
                $total = $base()->count();
                $rows = $select($base())->forPage($page, $per)->get()->map(function ($r) {
                    $r->old_data = $r->old_data ? json_decode($r->old_data, true) : null;
                    $r->new_data = $r->new_data ? json_decode($r->new_data, true) : null;

                    return $r;
                });
                $since = now()->utc()->subDay();
                $summary = [
                    'last_24h' => $base()->where('a.created_at', '>=', $since)->count(),
                    'failed_logins_24h' => $base()->where('a.action', 'auth.login_failed')->where('a.created_at', '>=', $since)->count(),
                    'deletes_24h' => $base()->where('a.action', 'DELETE')->where('a.created_at', '>=', $since)->count(),
                    'retention_days' => (int) config('omniflow.audit_retention_days', 365),
                ];

                return ['success' => true, 'logs' => $rows, 'total' => $total, 'page' => $page, 'per_page' => $per, 'summary' => $summary];
        }
    }
}
