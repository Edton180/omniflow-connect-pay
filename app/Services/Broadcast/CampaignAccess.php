<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Broadcast;

use App\Data\Viewer;
use Illuminate\Support\Facades\DB;

/**
 * Níveis de acesso aos disparos em massa, por usuário:
 *   full     gestão completa: cria, dispara, aprova, pausa, cancela, exporta e arquiva qualquer campanha
 *   creator  cria campanhas e cuida das próprias; com a aprovação ligada na empresa, elas esperam um gestor
 *   none     sem acesso
 * Administradores da empresa sempre têm gestão completa (não pode ser alterado).
 */
final class CampaignAccess
{
    public const LEVELS = ['full', 'creator', 'none'];

    public static function level(Viewer $viewer, ?string $tenantId): string
    {
        if ($tenantId === null || ! $viewer->canAccessTenant($tenantId)) {
            return 'none';
        }
        if ($viewer->isAdminOf($tenantId)) {
            return 'full';
        }
        $level = (string) DB::table('profiles')->where('id', $viewer->id)->value('campaign_access');

        return in_array($level, self::LEVELS, true) ? $level : 'none';
    }

    public static function approvalRequired(string $tenantId): bool
    {
        return (bool) DB::table('tenants')->where('id', $tenantId)->value('broadcast_approval');
    }

    /** Pode mexer nesta campanha (pausar, continuar, cancelar, disparar o rascunho)? */
    public static function canManage(Viewer $viewer, array $campaign): bool
    {
        $level = self::level($viewer, $campaign['tenant_id'] ?? null);

        return $level === 'full' || ($level === 'creator' && ($campaign['created_by'] ?? null) === $viewer->id);
    }
}
