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

            if (! DB::table('profiles')->where('id', $id)->exists()) {
                DB::table('profiles')->insert([
                    'id' => $id,
                    'full_name' => $name,
                    'setup_completed' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            DB::table('user_roles')->insertOrIgnore([
                'id' => Schema::newId(),
                'user_id' => $id,
                'tenant_id' => null,
                'role' => 'super_admin',
                'created_at' => $now,
            ]);

            return $id;
        });
    }
}
