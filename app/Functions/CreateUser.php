<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use App\Http\Controllers\Api\TwoFactorController;
use App\Models\User;
use App\Support\Accounts;
use App\Support\Audit;
use App\Support\PlatformTeam;
use Illuminate\Support\Str;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** Cadastro de usuário pela empresa (tela Usuários). */
class CreateUser extends ServerFunction
{
    private const ROLES = ['tenant_admin', 'manager', 'supervisor', 'agent', 'user', 'admin', 'super_admin'];

    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $action = (string) $request->input('action', 'create');
        if ($action !== 'create') {
            return $this->manage($request, $viewer, $action);
        }
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string', 'min:8'],
            'full_name' => ['required', 'string', 'max:190'],
            'phone' => ['nullable', 'string', 'max:40'],
            'tenant_id' => ['nullable', 'uuid'],
            'role' => ['required', 'string'],
            'queue_ids' => ['nullable', 'array'],
            'queue_ids.*' => ['uuid'],
            'queue_role' => ['nullable', 'string', 'max:40'],
            'can_takeover_ai' => ['nullable', 'boolean'],
        ]);
        $tenantId = $data['tenant_id'] ?? null;

        if (! in_array($data['role'], self::ROLES, true)) {
            $this->fail('Perfil de acesso inválido.');
        }
        if ($data['role'] === 'super_admin') {
            $this->requireSuperAdmin($viewer);
        }
        if (! $viewer->canPlatform('empresas')) {
            if (! $tenantId) {
                $this->fail('Informe a empresa do usuário.');
            }
            $this->requireAdmin($viewer, $tenantId);
        }
        // Equipe da Empresa Master: só quem administra a Empresa Master cadastra nela
        if ($tenantId && \App\Support\MasterTenant::is((string) $tenantId)) {
            $this->requireAdmin($viewer, $tenantId);
        }
        if ($tenantId) {
            $tenant = DB::table('tenants')->where('id', $tenantId)->first();
            if (! $tenant) {
                $this->fail('Empresa não encontrada.');
            }
            // A empresa do dono do sistema não tem limite de usuários
            $limit = \App\Support\MasterTenant::is((string) $tenantId) ? 0 : (int) ($tenant->max_users ?? 0);
            if ($limit > 0 && DB::table('profiles')->where('tenant_id', $tenantId)->count() >= $limit) {
                $this->fail("Limite de {$limit} usuários do plano atingido.");
            }
        }

        // E-mail que já tem conta: a pessoa passa a fazer parte desta empresa também (troca pelo topo,
        // com a senha que já usa). Não vale para o administrador do sistema.
        $existing = User::where('email', mb_strtolower(trim($data['email'])))->first();
        $linked = false;
        if ($existing && $tenantId && $data['role'] !== 'super_admin') {
            if (DB::table('user_roles')->where('user_id', $existing->id)->where('role', 'super_admin')->exists()) {
                $this->fail('Este e-mail é do administrador do sistema.', 422);
            }
            if (DB::table('user_roles')->where('user_id', $existing->id)->where('tenant_id', $tenantId)->exists()
                || DB::table('profiles')->where('id', $existing->id)->where('tenant_id', $tenantId)->exists()) {
                $this->fail('Esta pessoa já faz parte da empresa.', 422);
            }
            $result = ['user' => $existing, 'is_super_admin' => false];
            $linked = true;
            Audit::log('user.linked_to_company', ['email' => $existing->email, 'role' => $data['role']], 'auth', $existing->id, $tenantId);
        } else {
            $result = Accounts::register($data['email'], $data['password'], $data['full_name'], $tenantId);
        }
        $userId = $result['user']->id;
        $now = now();

        DB::transaction(function () use ($data, $tenantId, $userId, $now, $result, $linked) {
            if (! empty($data['phone']) && ! $linked) {
                DB::table('profiles')->where('id', $userId)->update(['phone' => $data['phone']]);
            }
            if (! $result['is_super_admin']) {
                DB::table('user_roles')->insertOrIgnore([
                    'id' => Schema::newId(), 'user_id' => $userId, 'tenant_id' => $data['role'] === 'super_admin' ? null : $tenantId,
                    'role' => $data['role'], 'created_at' => $now,
                ]);
            }
            $queues = $data['queue_ids'] ?? [];
            if ($queues && $tenantId) {
                $valid = DB::table('queues')->whereIn('id', $queues)->where('tenant_id', $tenantId)->pluck('id')->all();
                foreach ($valid as $queueId) {
                    if (Schema::has('user_queues')) {
                        $row = ['id' => Schema::newId(), 'user_id' => $userId, 'queue_id' => $queueId, 'role' => $data['queue_role'] ?? 'agent',
                            'can_takeover_ai' => (bool) ($data['can_takeover_ai'] ?? false), 'is_active' => true, 'created_at' => $now];
                        DB::table('user_queues')->insertOrIgnore(array_filter($row, fn ($v, $k) => Schema::hasColumn('user_queues', $k), ARRAY_FILTER_USE_BOTH));
                    }
                    $member = ['id' => Schema::newId(), 'user_id' => $userId, 'queue_id' => $queueId, 'tenant_id' => $tenantId, 'is_active' => true, 'created_at' => $now];
                    DB::table('queue_members')->insertOrIgnore(array_filter($member, fn ($v, $k) => Schema::hasColumn('queue_members', $k), ARRAY_FILTER_USE_BOTH));
                }
            }
        });

        return ['success' => true, 'linked' => $linked, 'user_id' => $userId,
            'message' => $linked ? 'A pessoa já tinha conta e agora faz parte desta empresa também.' : 'Usuário criado com sucesso'];
    }

    /**
     * Ações do administrador sobre um usuário existente (tela Usuários › Editar):
     *   update_email {userId, email} · update_password {userId, password} · reset_two_factor {userId}
     * O administrador da empresa só mexe em quem pertence apenas às empresas que ele administra, e
     * nunca no administrador do sistema.
     */
    private function manage(Request $request, Viewer $viewer, string $action): array
    {
        if (! in_array($action, ['update_email', 'update_password', 'reset_two_factor'], true)) {
            $this->fail('Ação desconhecida.', 422);
        }
        $userId = (string) $request->input('userId', $request->input('user_id', ''));
        if (! Str::isUuid($userId)) {
            $this->fail('Usuário inválido.', 422);
        }
        $user = User::find($userId);
        if (! $user) {
            $this->fail('Usuário não encontrado.', 404);
        }
        $this->authorizeTarget($viewer, $userId);
        $tenantId = DB::table('profiles')->where('id', $userId)->value('tenant_id');

        if ($action === 'update_email') {
            $email = mb_strtolower(trim((string) $request->input('email', '')));
            if (! filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 190) {
                $this->fail('E-mail inválido.', 422);
            }
            if (User::where('email', $email)->where('id', '<>', $userId)->exists()) {
                $this->fail('Já existe uma conta com este e-mail.', 422);
            }
            $user->forceFill(['email' => $email])->save();
            Audit::log('user.email_changed_by_admin', ['email' => $email], 'auth', $userId, $tenantId);

            return ['success' => true, 'message' => 'E-mail atualizado.'];
        }

        if ($action === 'update_password') {
            $password = (string) $request->input('password', '');
            if (mb_strlen($password) < 8 || mb_strlen($password) > 200) {
                $this->fail('A senha precisa ter pelo menos 8 caracteres.', 422);
            }
            $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
            // A pessoa entra de novo com a senha nova em todos os aparelhos
            if (config('session.driver') === 'database') {
                DB::table(config('session.table', 'sessions'))->where('user_id', $userId)->delete();
            }
            Audit::log('user.password_changed_by_admin', [], 'auth', $userId, $tenantId);

            return ['success' => true, 'message' => 'Senha atualizada.'];
        }

        TwoFactorController::clear($user);
        Audit::log('user.two_factor_reset_by_admin', [], 'auth', $userId, $tenantId);

        return ['success' => true, 'message' => 'Verificação em duas etapas desligada. A pessoa pode ligar de novo no Perfil.'];
    }

    private function authorizeTarget(Viewer $viewer, string $userId): void
    {
        if ($viewer->isSuperAdmin) {
            return;
        }
        if ($userId === $viewer->id) {
            $this->fail('Para alterar o próprio e-mail ou senha, use a tela Perfil (pede a senha atual).', 403);
        }
        $roles = DB::table('user_roles')->where('user_id', $userId)->get(['role', 'tenant_id']);
        if ($roles->contains(fn ($r) => $r->role === 'super_admin' || PlatformTeam::isRole($r->role))) {
            $this->fail('Somente o administrador do sistema altera esta conta.', 403);
        }
        $tenants = $roles->pluck('tenant_id')->push(DB::table('profiles')->where('id', $userId)->value('tenant_id'))
            ->filter()->unique()->values()->all();
        // Equipe da plataforma com a área Empresas: cuida dos usuários das empresas clientes (a Empresa Master, não)
        $master = \App\Support\MasterTenant::id();
        if ($viewer->canPlatform('empresas') && ! in_array($master, $tenants, true)) {
            return;
        }
        if (! $tenants || array_diff($tenants, $viewer->adminTenantIds)) {
            $this->fail('Apenas administradores da empresa do usuário podem fazer isso.', 403);
        }
    }
}
