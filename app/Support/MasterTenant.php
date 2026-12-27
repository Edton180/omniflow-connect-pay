<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Empresa do dono do sistema (a primeira, "Empresa Master", do super administrador). Ela não tem
 * limite de usuários, atendimentos, canais nem espaço, e não vence.
 */
class MasterTenant
{
    public static function id(): ?string
    {
        $id = DB::table('tenants')->where('slug', 'master-admin')->value('id');
        if ($id) {
            return (string) $id;
        }
        // Instalação antiga em que a empresa mudou de endereço: a empresa do primeiro super admin
        $id = DB::table('user_roles')->join('profiles', 'profiles.id', '=', 'user_roles.user_id')
            ->where('user_roles.role', 'super_admin')->whereNotNull('profiles.tenant_id')
            ->orderBy('user_roles.created_at')->value('profiles.tenant_id');

        return $id ? (string) $id : null;
    }

    public static function is(?string $tenantId): bool
    {
        return $tenantId !== null && $tenantId !== '' && $tenantId === self::id();
    }
}
