<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use App\Support\Audit;
use App\Support\MasterTenant;
use App\Support\PlatformTeam;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * platform-team: equipe da Empresa Master e o que cada pessoa pode fazer na plataforma.
 * Só o super admin (o dono) usa.
 *   list                      áreas disponíveis e pessoas da Empresa Master com as áreas de cada uma
 *   set {user_id, areas[]}    troca as áreas liberadas da pessoa (lista vazia tira todas)
 */
class PlatformTeamFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $master = MasterTenant::id();
        if (! $master) {
            $this->fail('A Empresa Master ainda não existe.', 422);
        }

        return (string) $request->input('action', 'list') === 'set'
            ? $this->set($request, $master)
            : $this->list($master);
    }

    private function list(string $master): array
    {
        $supers = DB::table('user_roles')->where('role', 'super_admin')->pluck('user_id')->all();
        $members = DB::table('profiles as p')->join('users as u', 'u.id', '=', 'p.id')
            ->where(fn ($q) => $q->where('p.tenant_id', $master)
                ->orWhereIn('p.id', DB::table('user_roles')->where('tenant_id', $master)->select('user_id')))
            ->whereNotIn('p.id', $supers ?: ['-'])
            ->orderBy('p.full_name')
            ->get(['p.id', 'p.full_name', 'u.email', 'u.is_active']);
        $roles = DB::table('user_roles')->whereIn('user_id', $members->pluck('id'))->where('tenant_id', $master)->get(['user_id', 'role'])->groupBy('user_id');

        return [
            'success' => true,
            'master_id' => $master,
            'master_name' => DB::table('tenants')->where('id', $master)->value('name'),
            'areas' => collect(PlatformTeam::AREAS)->map(fn ($a, $key) => ['key' => $key, 'label' => $a['label'], 'description' => $a['description']])->values()->all(),
            'members' => $members->map(function ($m) use ($roles) {
                $mine = collect($roles[$m->id] ?? [])->pluck('role');

                return [
                    'id' => $m->id,
                    'full_name' => $m->full_name,
                    'email' => $m->email,
                    'is_active' => (bool) $m->is_active,
                    'roles' => $mine->reject(fn ($r) => PlatformTeam::isRole($r))->values()->all(),
                    'areas' => $mine->map(fn ($r) => PlatformTeam::areaOf($r))->filter()->values()->all(),
                ];
            })->all(),
        ];
    }

    private function set(Request $request, string $master): array
    {
        $userId = (string) $request->input('user_id', '');
        $areas = array_values(array_unique(array_map('strval', (array) $request->input('areas', []))));
        if (! Str::isUuid($userId)) {
            $this->fail('Usuário inválido.', 422);
        }
        if ($unknown = array_diff($areas, array_keys(PlatformTeam::AREAS))) {
            $this->fail('Área desconhecida: '.implode(', ', $unknown).'.', 422);
        }
        if (DB::table('user_roles')->where('user_id', $userId)->where('role', 'super_admin')->exists()) {
            $this->fail('O administrador do sistema já tem acesso a tudo.', 422);
        }
        $inMaster = DB::table('profiles')->where('id', $userId)->where('tenant_id', $master)->exists()
            || DB::table('user_roles')->where('user_id', $userId)->where('tenant_id', $master)->whereNotIn('role', array_map([PlatformTeam::class, 'role'], array_keys(PlatformTeam::AREAS)))->exists();
        if (! $inMaster) {
            $this->fail('Só quem é da Empresa Master recebe acesso à plataforma. Cadastre a pessoa em Usuários da sua empresa.', 422);
        }

        $before = DB::table('user_roles')->where('user_id', $userId)->where('role', 'like', PlatformTeam::PREFIX.'%')->pluck('role')
            ->map(fn ($r) => PlatformTeam::areaOf($r))->filter()->values()->all();
        DB::transaction(function () use ($userId, $areas, $master) {
            DB::table('user_roles')->where('user_id', $userId)->where('role', 'like', PlatformTeam::PREFIX.'%')->delete();
            foreach ($areas as $area) {
                DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $userId, 'tenant_id' => $master,
                    'role' => PlatformTeam::role($area), 'created_at' => now()]);
            }
        });
        Audit::log('platform_team.areas_changed', ['antes' => $before, 'depois' => $areas], 'user_roles', $userId, $master);

        return ['success' => true, 'areas' => $areas, 'message' => $areas ? 'Acesso à plataforma atualizado.' : 'Acesso à plataforma retirado.'];
    }
}
