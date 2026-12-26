<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Broadcast;

use App\Data\DataException;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;

/**
 * Níveis de acesso aos modelos de mensagem (tabela quick_replies), por usuário:
 *   full  cria, edita e apaga qualquer modelo (padrão, igual ao comportamento antigo)
 *   own   usa todos, mas só cria, edita e apaga os próprios
 *   use   só usa os modelos prontos
 * Administradores da empresa sempre têm acesso completo.
 */
final class TemplateAccess
{
    public const LEVELS = ['full', 'own', 'use'];

    public const USES = ['service', 'campaign', 'sequence', 'scheduled'];

    public static function level(Viewer $viewer, ?string $tenantId): string
    {
        if ($viewer->isService || $viewer->isSuperAdmin || ($tenantId !== null && $viewer->isAdminOf($tenantId))) {
            return 'full';
        }
        $level = (string) DB::table('profiles')->where('id', $viewer->id)->value('template_access');

        return in_array($level, self::LEVELS, true) ? $level : 'full';
    }

    /** Confere a gravação e devolve a linha com os campos arrumados. */
    public static function check(array $row, ?array $old, Viewer $viewer): array
    {
        $tenant = $old['tenant_id'] ?? $row['tenant_id'] ?? null;
        $level = self::level($viewer, $tenant);
        if ($level === 'use' || ($level === 'own' && $old !== null && ($old['created_by'] ?? null) !== $viewer->id)) {
            throw new DataException($old === null ? 'Você só pode usar os modelos prontos.' : 'Você só pode alterar os modelos que criou.', 403, 'forbidden');
        }
        if ($old === null && ! $viewer->isService) {
            $row['created_by'] = $viewer->id;
        } else {
            unset($row['created_by']);
        }
        foreach (['uses' => self::USES, 'queue_ids' => null] as $col => $allowed) {
            if (! array_key_exists($col, $row)) {
                continue;
            }
            $list = is_array($row[$col]) ? $row[$col] : (json_decode((string) $row[$col], true) ?: []);
            $list = array_values(array_unique(array_filter(array_map('strval', $list), fn ($v) => $v !== '' && ($allowed === null || in_array($v, $allowed, true)))));
            $row[$col] = $list ? json_encode($list) : null;
        }

        return $row;
    }

    public static function checkDelete(array $old, Viewer $viewer): void
    {
        self::check([], $old, $viewer);
    }
}
