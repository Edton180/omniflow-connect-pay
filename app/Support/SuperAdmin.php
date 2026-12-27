<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use InvalidArgumentException;

/**
 * Cria (ou promove) o super administrador do sistema: conta de login, perfil e
 * papel "super_admin". Usado pelos instaladores, pelo seeder e por
 * "php artisan omniflow:admin".
 */
class SuperAdmin
{
    public static function exists(): bool
    {
        return DB::table('user_roles')->where('role', 'super_admin')->exists();
    }

    /** @return string id do usuário */
    public static function create(string $email, string $password, string $name = 'Administrador'): string
    {
        $email = mb_strtolower(trim($email));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new InvalidArgumentException('E-mail inválido.');
        }
        if (mb_strlen($password) < 8) {
            throw new InvalidArgumentException('A senha precisa ter pelo menos 8 caracteres.');
        }

        return DB::transaction(function () use ($email, $password, $name) {
            $now = now();
            $user = DB::table('users')->where('email', $email)->first();
            $id = $user->id ?? Schema::newId();

            if ($user) {
                DB::table('users')->where('id', $id)->update([
                    'password' => Hash::make($password),
                    'is_active' => true,
                    'updated_at' => $now,
                ]);
            } else {
                DB::table('users')->insert([
                    'id' => $id,
                    'name' => $name,
                    'email' => $email,
                    'email_verified_at' => $now,
                    'password' => Hash::make($password),
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            self::attachMaster($id, $name);

            return $id;
        });
    }

    /**
     * Liga o administrador à empresa "master" (criada se não existir) como
     * administrador dela e garante o papel super_admin.
     */
    public static function attachMaster(string $id, string $name = 'Administrador'): void
    {
        $now = now();
        // Empresa "master": o super admin também opera como uma empresa
        // (canais, tickets, CRM), como no cadastro do primeiro usuário.
        $tenantId = DB::table('tenants')->where('slug', 'master-admin')->value('id');
        if (! $tenantId) {
            $tenantId = Schema::newId();
            DB::table('tenants')->insert([
                'id' => $tenantId,
                'name' => 'Empresa Master',
                'slug' => 'master-admin',
                'is_active' => true,
                'subscription_status' => 'active',
                'max_users' => null,
                'max_tickets' => null,
                'expiry_date' => null, // empresa do dono: sem vencimento
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        if (! DB::table('profiles')->where('id', $id)->exists()) {
            DB::table('profiles')->insert([
                'id' => $id,
                'full_name' => $name,
                'tenant_id' => $tenantId,
                'setup_completed' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        } else {
            DB::table('profiles')->where('id', $id)->whereNull('tenant_id')->update(['tenant_id' => $tenantId]);
        }
        DB::table('user_roles')->insertOrIgnore([
            'id' => Schema::newId(),
            'user_id' => $id,
            'tenant_id' => $tenantId,
            'role' => 'tenant_admin',
            'created_at' => $now,
        ]);

        // (o índice único não impede duplicata com tenant_id nulo no MySQL)
        if (! DB::table('user_roles')->where('user_id', $id)->where('role', 'super_admin')->exists()) {
            DB::table('user_roles')->insert([
                'id' => Schema::newId(),
                'user_id' => $id,
                'tenant_id' => null,
                'role' => 'super_admin',
                'created_at' => $now,
            ]);
        }

    }
}
