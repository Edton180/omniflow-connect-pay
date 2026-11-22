<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Database\Seeders;

use App\Data\Schema;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Dados para os testes de ponta a ponta (Playwright): a demonstração completa e mais um
 * administrador da empresa. Senha de todos: demo12345.
 *
 *   php artisan migrate:fresh --force --seeder=E2eSeeder
 *
 * Super Admin: admin@demo.omniflow · Admin da Empresa: gestor@demo.omniflow · Atendente: atendente@demo.omniflow
 */
class E2eSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([DatabaseSeeder::class, DemoSeeder::class]);

        $tenant = DB::table('tenants')->where('slug', 'master-admin')->value('id');
        $now = now();
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Gestora da Loja', 'email' => 'gestor@demo.omniflow', 'email_verified_at' => $now,
            'password' => Hash::make('demo12345'), 'is_active' => true, 'created_at' => $now, 'updated_at' => $now]);
        DB::table('profiles')->insert(['id' => $id, 'full_name' => 'Gestora da Loja', 'tenant_id' => $tenant, 'setup_completed' => true, 'created_at' => $now, 'updated_at' => $now]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => 'tenant_admin', 'created_at' => $now]);
    }
}
