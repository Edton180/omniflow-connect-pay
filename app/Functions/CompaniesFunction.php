<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Support\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * companies: empresas em que a pessoa trabalha (com papel em mais de uma) e a troca da empresa ativa.
 *   list · switch {tenantId}
 * A empresa ativa é a do perfil: as telas, a distribuição de atendimentos e os relatórios usam ela.
 */
class CompaniesFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        if ($viewer->isSuperAdmin) {
            $this->fail('O administrador do sistema escolhe a empresa pelo seletor do topo.', 422);
        }
        $roles = DB::table('user_roles')->where('user_id', $viewer->id)->whereNotNull('tenant_id')->get(['tenant_id', 'role']);
        $current = DB::table('profiles')->where('id', $viewer->id)->value('tenant_id');
        $ids = $roles->pluck('tenant_id')->push($current)->filter()->unique()->values();

        if ((string) $request->input('action', 'list') === 'switch') {
            $target = (string) $request->input('tenantId');
            if (! $ids->contains($target)) {
                $this->fail('Você não faz parte desta empresa.', 403);
            }
            if (! DB::table('tenants')->where('id', $target)->where('is_active', true)->exists()) {
                $this->fail('Esta empresa está desativada.', 422);
            }
            if ($target !== $current) {
                DB::table('profiles')->where('id', $viewer->id)->update(['tenant_id' => $target, 'updated_at' => now()]);
                Audit::log('auth.company_switched', ['from' => $current, 'to' => $target], 'auth', $viewer->id, $target);
                $current = $target;
            }
        }

        $tenants = DB::table('tenants')->whereIn('id', $ids)->orderBy('name')->get(['id', 'name', 'logo_url', 'is_active']);

        return ['success' => true, 'current' => $current, 'companies' => $tenants->map(fn ($t) => [
            'id' => $t->id, 'name' => $t->name, 'logo_url' => $t->logo_url, 'is_active' => (bool) $t->is_active,
            'role' => $roles->firstWhere('tenant_id', $t->id)?->role, 'current' => $t->id === $current,
        ])->values()->all()];
    }
}
