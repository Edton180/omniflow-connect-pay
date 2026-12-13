<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use App\Models\User;
use App\Support\Accounts;
use App\Support\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/** Cadastro de usuário pela empresa (tela Usuários). */
class CreateUser extends ServerFunction
{
    private const ROLES = ['tenant_admin', 'manager', 'supervisor', 'agent', 'user', 'admin', 'super_admin'];

    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $action = (string) $request->input('action', '');
        if (in_array($action, ['update_email', 'update_password'], true)) {
            return $this->updateLogin($request, $viewer, $action);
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
        if (! $viewer->isSuperAdmin) {
            if (! $tenantId) {
                $this->fail('Informe a empresa do usuário.');
            }
            $this->requireAdmin($viewer, $tenantId);
        }
        if ($tenantId) {
            $tenant = DB::table('tenants')->where('id', $tenantId)->first();
            if (! $tenant) {
                $this->fail('Empresa não encontrada.');
            }
            $limit = (int) ($tenant->max_users ?? 0);
            if ($limit > 0 && DB::table('profiles')->where('tenant_id', $tenantId)->count() >= $limit) {
                $this->fail("Limite de {$limit} usuários do plano atingido.");
            }
        }

        $result = Accounts::register($data['email'], $data['password'], $data['full_name'], $tenantId);
        $userId = $result['user']->id;
        $now = now();

        DB::transaction(function () use ($data, $tenantId, $userId, $now, $result) {
            if (! empty($data['phone'])) {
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

        return ['success' => true, 'message' => 'Usuário criado com sucesso', 'user_id' => $userId];
    }

    /**
     * Troca de e-mail ou senha de um usuário pelo administrador (tela Editar Usuário).
     * Só o super admin mexe em outro super admin; o admin da empresa só nos usuários da própria empresa.
     */
    private function updateLogin(Request $request, Viewer $viewer, string $action): array
    {
        $data = $request->validate([
            'userId' => ['required', 'uuid'],
            'email' => [$action === 'update_email' ? 'required' : 'nullable', 'email', 'max:190'],
            'password' => [$action === 'update_password' ? 'required' : 'nullable', 'string', 'min:8', 'max:200'],
        ]);
        /** @var User|null $user */
        $user = User::find($data['userId']);
        if (! $user) {
            $this->fail('Usuário não encontrado.', 404);
        }
        $targetIsSuper = DB::table('user_roles')->where('user_id', $user->id)->where('role', 'super_admin')->exists();
        if ($targetIsSuper) {
            $this->requireSuperAdmin($viewer);
        }
        $tenantId = DB::table('profiles')->where('id', $user->id)->value('tenant_id');
        if (! $viewer->isSuperAdmin) {
            if (! $tenantId) {
                $this->fail('Apenas administradores podem fazer isso.', 403);
            }
            $this->requireAdmin($viewer, $tenantId);
        }

        if ($action === 'update_email') {
            $email = mb_strtolower(trim($data['email']));
            if ($email === $user->email) {
                return ['success' => true, 'message' => 'E-mail sem alteração'];
            }
            if (User::where('email', $email)->where('id', '<>', $user->id)->exists()) {
                throw ValidationException::withMessages(['email' => 'Já existe uma conta com este e-mail.']);
            }
            $user->email = $email;
        } else {
            $user->password = $data['password'];
            $user->setRememberToken(Str::random(60));
        }
        $user->save();

        // Encerra as sessões abertas do usuário: o login mudou
        if (config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
        }
        Audit::log('auth.account_changed_by_admin', ['campos' => [$action === 'update_email' ? 'email' : 'senha']], 'auth', (string) $user->id, $tenantId, $viewer->id);

        return ['success' => true, 'message' => $action === 'update_email' ? 'E-mail atualizado' : 'Senha atualizada'];
    }
}
