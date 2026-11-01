<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Eventos de segurança e de sistema na auditoria (login, backup, atualização, tokens...).
 * As alterações de dados das tabelas auditadas são gravadas automaticamente pelos Hooks.
 * Nunca interrompe a operação: se a gravação falhar, só registra no log.
 */
final class Audit
{
    /** Chaves que nunca vão para o histórico. */
    private const SECRET = '/(pass(word)?|secret|token|api_?key|private|credential|certificate|csc|authorization)/i';

    public static function log(string $action, array $data = [], ?string $entity = null, ?string $entityId = null, ?string $tenantId = null, ?string $userId = null): void
    {
        try {
            $viewer = Viewer::current();
            $request = app()->bound('request') ? request() : null;
            DB::table('audit_logs')->insert([
                'id' => Schema::newId(),
                'user_id' => $userId ?? $viewer->id,
                'tenant_id' => $tenantId ?? ($viewer->isSuperAdmin ? null : ($viewer->tenantIds[0] ?? null)),
                'action' => mb_substr($action, 0, 100),
                'entity_type' => $entity ?? explode('.', $action)[0],
                'entity_id' => $entityId && preg_match('/^[0-9a-f-]{36}$/i', $entityId) ? $entityId : null,
                'old_data' => null,
                'new_data' => $data ? json_encode(self::redact($data), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
                'ip_address' => $request?->ip(),
                'user_agent' => $request ? mb_substr((string) $request->userAgent(), 0, 500) : (app()->runningInConsole() ? 'console' : null),
                'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            ]);
        } catch (Throwable $e) {
            report($e);
        }
    }

    public static function redact(array $data): array
    {
        foreach ($data as $k => $v) {
            if (is_string($k) && preg_match(self::SECRET, $k) && $v !== null && $v !== '') {
                $data[$k] = '••••';
            } elseif (is_array($v)) {
                $data[$k] = self::redact($v);
            }
        }

        return $data;
    }
}
