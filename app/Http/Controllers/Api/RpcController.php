<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\Hooks;
use App\Data\Schema;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Support\Settings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Funções de banco chamadas pelas telas (POST /api/rpc/{nome}).
 */
class RpcController extends Controller
{
    public function __invoke(Request $request, string $name): JsonResponse
    {
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);
        $args = $request->json()->all();

        $data = match ($name) {
            'get_users_with_emails' => $this->usersWithEmails($viewer),
            'auto_assign_tenant' => $this->autoAssignTenant($viewer, $args),
            'get_agent_performance' => $this->agentPerformance($viewer, $args),
            default => abort(404, "Função desconhecida: {$name}"),
        };

        return response()->json(['data' => $data]);
    }

    /** Usuários com e-mail. Super admin vê todos; admin da empresa, os da empresa. */
    private function usersWithEmails(Viewer $viewer): array
    {
        $q = DB::table('profiles as p')
            ->leftJoin('users as u', 'u.id', '=', 'p.id')
            ->leftJoin('tenants as t', 't.id', '=', 'p.tenant_id')
            ->orderByDesc('p.created_at')
            ->select('p.id', 'u.email', 'p.full_name', 'p.phone', 'p.tenant_id', 't.name as tenant_name', 'p.created_at');
        $memberOf = [];
        if (! $viewer->canPlatform('empresas')) {
            abort_unless($viewer->adminTenantIds, 403, 'Apenas administradores.');
            // Também quem faz parte da empresa com a empresa ativa em outra (trabalha em mais de uma)
            $memberOf = DB::table('user_roles')->whereIn('tenant_id', $viewer->adminTenantIds)->pluck('tenant_id', 'user_id')->all();
            $q->where(fn ($w) => $w->whereIn('p.tenant_id', $viewer->adminTenantIds)->orWhereIn('p.id', array_keys($memberOf)));
        }
        $names = $memberOf ? DB::table('tenants')->whereIn('id', array_unique($memberOf))->pluck('name', 'id')->all() : [];

        return $q->get()->map(fn ($r) => [
            'id' => $r->id,
            'email' => $r->email ?? 'user_'.substr($r->id, 0, 8).'@system.local',
            'full_name' => $r->full_name,
            'phone' => $r->phone,
            'tenant_id' => in_array($r->tenant_id, $viewer->adminTenantIds, true) || ! isset($memberOf[$r->id]) ? $r->tenant_id : $memberOf[$r->id],
            'tenant_name' => in_array($r->tenant_id, $viewer->adminTenantIds, true) || ! isset($memberOf[$r->id]) ? $r->tenant_name : ($names[$memberOf[$r->id]] ?? null),
            'created_at' => Schema::isoDate($r->created_at),
        ])->all();
    }

    /** Cria a empresa do usuário que acabou de se cadastrar (assistente inicial). */
    private function autoAssignTenant(Viewer $viewer, array $args): ?string
    {
        $userId = (string) ($args['_user_id'] ?? $viewer->id);
        abort_unless($userId === $viewer->id || $viewer->isSuperAdmin, 403);
        $existing = DB::table('user_roles')->where('user_id', $userId)->whereNotNull('tenant_id')->value('tenant_id');
        if ($existing) {
            return $existing;
        }

        return DB::transaction(function () use ($userId, $args) {
            $id = Schema::newId();
            $now = now();
            DB::table('tenants')->insert([
                'id' => $id,
                'name' => trim((string) ($args['_company_name'] ?? '')) ?: 'Minha Empresa',
                'slug' => 'tenant-'.Str::lower(Str::random(8)),
                'is_active' => true,
                // Empresa criada pelo assistente começa em teste, como no cadastro público (sem isso ficava sem vencimento)
                'subscription_status' => 'trial',
                'expiry_date' => $now->copy()->utc()->addDays(max(1, (int) Settings::get('trial_days')))->format('Y-m-d H:i:s.u'),
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('profiles')->where('id', $userId)->update(['tenant_id' => $id, 'updated_at' => $now]);
            DB::table('user_roles')->insertOrIgnore([
                'id' => Schema::newId(), 'user_id' => $userId, 'tenant_id' => $id,
                'role' => 'tenant_admin', 'created_at' => $now,
            ]);
            Hooks::afterInsert('tenants', (array) DB::table('tenants')->where('id', $id)->first(), Viewer::service());

            return $id;
        });
    }

    /** Desempenho dos atendentes (tela Relatórios de atendentes). */
    private function agentPerformance(Viewer $viewer, array $args): array
    {
        $tenantId = $args['p_tenant_id'] ?? null;
        if (! $viewer->isSuperAdmin) {
            $tenantId = $tenantId ?: $viewer->primaryTenantId();
            abort_unless($tenantId && $viewer->canAccessTenant($tenantId), 403, 'Sem acesso.');
        }

        $agents = DB::table('profiles as p')
            ->whereExists(fn ($q) => $q->selectRaw('1')->from('user_roles as ur')->whereColumn('ur.user_id', 'p.id')
                ->whereIn('ur.role', ['agent', 'admin', 'tenant_admin', 'manager', 'supervisor']))
            ->when($tenantId, fn ($q) => $q->where('p.tenant_id', $tenantId))
            ->select('p.id', 'p.full_name', 'p.tenant_id', 'p.avatar_url')
            ->get();
        if ($agents->isEmpty()) {
            return [];
        }
        $ids = $agents->pluck('id')->all();

        $tickets = DB::table('tickets')->whereIn('assigned_to', $ids)
            ->groupBy('assigned_to')
            ->selectRaw("assigned_to, COUNT(*) as total, SUM(status = 'closed') as closed,
                AVG(CASE WHEN closed_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, created_at, closed_at) END) as avg_sec")
            ->get()->keyBy('assigned_to');
        $evals = DB::table('evaluations')->whereIn('agent_id', $ids)
            ->groupBy('agent_id')->selectRaw('agent_id, AVG(score) as avg_score, COUNT(*) as total')
            ->get()->keyBy('agent_id');

        return $agents->map(function ($a) use ($tickets, $evals) {
            $t = $tickets[$a->id] ?? null;
            $e = $evals[$a->id] ?? null;

            return [
                'agent_id' => $a->id,
                'full_name' => $a->full_name,
                'avatar_url' => $a->avatar_url,
                'tenant_id' => $a->tenant_id,
                'total_tickets' => (int) ($t->total ?? 0),
                'closed_tickets' => (int) ($t->closed ?? 0),
                'avg_resolution_min' => $t && $t->avg_sec !== null ? round($t->avg_sec / 60, 1) : 0,
                'avg_satisfaction' => $e ? round((float) $e->avg_score, 2) : 0,
                'total_evaluations' => (int) ($e->total ?? 0),
            ];
        })->sortByDesc('total_tickets')->values()->all();
    }
}
