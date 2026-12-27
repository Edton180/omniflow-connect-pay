<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Hooks;
use App\Data\Schema;
use App\Data\Viewer;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Criação de contas (cadastro público, convite de usuário pela empresa e
 * primeira conta do sistema).
 */
class Accounts
{
    /**
     * Cria login + perfil. O primeiro usuário do sistema vira super
     * administrador com uma empresa "master" para operar.
     *
     * @return array{user: User, is_super_admin: bool, master_tenant_id: ?string}
     */
    public static function register(string $email, string $password, ?string $fullName = null, ?string $tenantId = null, array $meta = []): array
    {
        $email = mb_strtolower(trim($email));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw ValidationException::withMessages(['email' => 'E-mail inválido.']);
        }
        if (mb_strlen($password) < 8) {
            throw ValidationException::withMessages(['password' => 'A senha precisa ter pelo menos 8 caracteres.']);
        }
        if (User::where('email', $email)->exists()) {
            throw ValidationException::withMessages(['email' => 'Já existe uma conta com este e-mail.']);
        }
        $name = trim((string) $fullName) ?: explode('@', $email)[0];

        return DB::transaction(function () use ($email, $password, $name, $tenantId, $meta) {
            $first = ! DB::table('user_roles')->where('role', 'super_admin')->exists();
            $user = User::create([
                'name' => $name,
                'email' => $email,
                'password' => $password,
                'is_active' => true,
                'email_verified_at' => now(),
                'meta' => array_merge($meta, ['full_name' => $name]),
            ]);
            $now = now();
            $masterTenantId = null;

            if ($first) {
                $masterTenantId = DB::table('tenants')->where('slug', 'master-admin')->value('id');
                if (! $masterTenantId) {
                    $masterTenantId = Schema::newId();
                    $tenant = [
                        'id' => $masterTenantId,
                        'name' => 'Empresa Master',
                        'slug' => 'master-admin',
                        'is_active' => true,
                        'subscription_status' => 'active',
                        'max_users' => null,
                        'max_tickets' => null,
                        'expiry_date' => null, // empresa do dono: sem vencimento
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                    $tenant = array_filter($tenant, fn ($v, $k) => Schema::hasColumn('tenants', $k), ARRAY_FILTER_USE_BOTH);
                    DB::table('tenants')->insert($tenant);
                }
                $tenantId = $masterTenantId;
            }

            DB::table('profiles')->insert([
                'id' => $user->id,
                'full_name' => $name,
                'tenant_id' => $tenantId,
                'setup_completed' => $first,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            if ($first) {
                foreach ([['super_admin', null], ['tenant_admin', $masterTenantId]] as [$role, $tid]) {
                    DB::table('user_roles')->insertOrIgnore([
                        'id' => Schema::newId(), 'user_id' => $user->id, 'tenant_id' => $tid,
                        'role' => $role, 'created_at' => $now,
                    ]);
                }
            }
            Hooks::afterInsert('profiles', (array) DB::table('profiles')->where('id', $user->id)->first(), Viewer::service());

            return ['user' => $user, 'is_super_admin' => $first, 'master_tenant_id' => $masterTenantId];
        });
    }
}
