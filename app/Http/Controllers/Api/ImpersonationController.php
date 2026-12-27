<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use App\Support\AuthUser;
use App\Support\MasterTenant;
use App\Support\PlatformTeam;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * "Entrar como": o super admin (dono do sistema) assume o login de qualquer usuário, ou do
 * administrador de uma empresa, e vê exatamente as telas e funções dele. A sessão guarda quem
 * entrou ("impersonator_id") para voltar ao super admin sem pedir a senha de novo. Tudo fica
 * na auditoria da empresa do usuário.
 */
class ImpersonationController extends Controller
{
    public const KEY = 'impersonator_id';

    public function start(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user_id' => ['required_without:tenant_id', 'nullable', 'uuid'],
            'tenant_id' => ['required_without:user_id', 'nullable', 'uuid'],
        ]);
        /** @var User $admin */
        $admin = $request->user();
        if ($request->session()->has(self::KEY)) {
            return DataController::error('Volte ao super admin antes de entrar em outra conta.', 409, 'already_impersonating');
        }
        if (! self::canEnter((string) $admin->id)) {
            return DataController::error('Só o super admin (ou quem ele liberou para o suporte) pode entrar como outro usuário.', 403, 'forbidden');
        }

        $targetId = $data['user_id'] ?? self::tenantUser($data['tenant_id']);
        if (! $targetId) {
            return DataController::error('Esta empresa ainda não tem usuário ativo para entrar.', 404, 'not_found');
        }
        $target = User::find($targetId);
        if (! $target) {
            return DataController::error('Usuário não encontrado.', 404, 'not_found');
        }
        if ((string) $target->id === (string) $admin->id || self::isSuperAdmin((string) $target->id)) {
            return DataController::error('Não é possível entrar como outro super admin.', 422, 'invalid_target');
        }
        // Equipe do suporte: só nas empresas clientes, nunca na conta de outra pessoa da Empresa Master
        if (! self::isSuperAdmin((string) $admin->id) && self::inMaster((string) $target->id)) {
            return DataController::error('Só o super admin entra na conta de quem é da Empresa Master.', 403, 'forbidden');
        }
        if (! $target->is_active) {
            return DataController::error('Este usuário está desativado. Ative-o antes de entrar como ele.', 422, 'user_banned');
        }

        // Na auditoria do super admin (sem empresa): a empresa não recebe aviso de que ele entrou
        Audit::log('auth.impersonate_start', ['usuario' => $target->email, 'empresa' => self::tenantName((string) $target->id)], 'auth', (string) $target->id, null, (string) $admin->id);
        // Sem "lembrar login": ao fechar o navegador, a conta assumida não fica aberta
        Auth::login($target);
        $request->session()->regenerate();
        $request->session()->put(self::KEY, (string) $admin->id);

        return response()->json(['user' => AuthUser::user($target), 'session' => AuthUser::session($target)]);
    }

    public function stop(Request $request): JsonResponse
    {
        $adminId = $request->session()->get(self::KEY);
        if (! $adminId) {
            return DataController::error('Você não está usando a conta de outro usuário.', 409, 'not_impersonating');
        }
        $admin = User::find($adminId);
        $targetId = (string) Auth::id();
        $request->session()->forget(self::KEY);
        // O super admin foi desativado ou perdeu o papel enquanto isso: encerra tudo
        if (! $admin || ! $admin->is_active || ! self::canEnter((string) $admin->id)) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return DataController::error('Sessão encerrada. Entre de novo.', 401, 'unauthenticated');
        }
        Auth::login($admin);
        $request->session()->regenerate();
        Audit::log('auth.impersonate_stop', ['usuario' => User::find($targetId)?->email, 'empresa' => self::tenantName($targetId)], 'auth', $targetId, null, (string) $admin->id);

        return response()->json(['user' => AuthUser::user($admin), 'session' => AuthUser::session($admin)]);
    }

    /** Quem entrou como o usuário atual (nulo fora do "Entrar como"). */
    public static function impersonator(): ?User
    {
        $request = app()->bound('request') ? request() : null;
        $id = $request && $request->hasSession() ? $request->session()->get(self::KEY) : null;

        return $id ? User::find($id) : null;
    }

    private static function tenantName(string $userId): ?string
    {
        return DB::table('profiles')->join('tenants', 'tenants.id', '=', 'profiles.tenant_id')->where('profiles.id', $userId)->value('tenants.name');
    }

    private static function isSuperAdmin(string $userId): bool
    {
        return DB::table('user_roles')->where('user_id', $userId)->where('role', 'super_admin')->exists();
    }

    /** Super admin ou pessoa da Empresa Master com a área Suporte às empresas. */
    private static function canEnter(string $userId): bool
    {
        return self::isSuperAdmin($userId) || DB::table('user_roles')->where('user_id', $userId)
            ->where('role', PlatformTeam::role('suporte'))->where('tenant_id', MasterTenant::id())->exists();
    }

    private static function inMaster(string $userId): bool
    {
        $master = MasterTenant::id();

        return $master !== null && (DB::table('profiles')->where('id', $userId)->where('tenant_id', $master)->exists()
            || DB::table('user_roles')->where('user_id', $userId)->where('tenant_id', $master)->exists());
    }

    /** Usuário de entrada da empresa: o administrador mais antigo; sem ele, o usuário ativo mais antigo. */
    private static function tenantUser(string $tenantId): ?string
    {
        $active = fn ($q) => $q->join('users', 'users.id', '=', 'profiles.id')->where('users.is_active', true)
            ->whereNotIn('users.id', DB::table('user_roles')->where('role', 'super_admin')->select('user_id'))
            ->orderBy('users.created_at')->value('users.id');

        return $active(DB::table('profiles')->where('profiles.tenant_id', $tenantId)
            ->whereIn('profiles.id', DB::table('user_roles')->where('tenant_id', $tenantId)->where('role', 'tenant_admin')->select('user_id')))
            ?? $active(DB::table('profiles')->where('profiles.tenant_id', $tenantId));
    }
}
