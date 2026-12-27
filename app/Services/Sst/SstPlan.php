<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Support\MediaStorage;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * O que o plano da clínica libera no módulo de Segurança do Trabalho: o próprio módulo (opcional, vendido à parte)
 * e o espaço para documentos (`features.sst_storage_mb` do plano; vazio = sem limite).
 */
class SstPlan
{
    public static function features(string $tenantId): array
    {
        $planId = DB::table('tenants')->where('id', $tenantId)->value('plan_id');
        $raw = $planId ? DB::table('plans')->where('id', $planId)->value('features') : null;

        return is_array($raw) ? $raw : (json_decode((string) $raw, true) ?: []);
    }

    /** Mesma regra da tela: opcional só vale ligado no plano ou na liberação da empresa. */
    public static function enabled(string $tenantId): bool
    {
        $override = DB::table('tenant_feature_overrides')->where('tenant_id', $tenantId)->where('feature_key', 'sst')->value('enabled');
        if ($override !== null) {
            return (bool) $override;
        }

        return ! empty(self::features($tenantId)['modules']['sst']);
    }

    /** Limite em bytes, ou null quando o plano não limita. */
    public static function storageLimit(string $tenantId): ?int
    {
        if (\App\Support\MasterTenant::is($tenantId)) {
            return null;
        }
        $mb = self::features($tenantId)['sst_storage_mb'] ?? null;

        return is_numeric($mb) && (int) $mb > 0 ? (int) $mb * 1024 * 1024 : null;
    }

    /** Bytes usados na pasta privada de documentos da clínica (guardado por 10 minutos). */
    public static function storageUsed(string $tenantId): int
    {
        return (int) Cache::remember('sst-storage:'.$tenantId, 600, function () use ($tenantId) {
            $disk = MediaStorage::disk();
            $sum = 0;
            foreach ($disk->allFiles('sst-docs/'.$tenantId) as $f) {
                $sum += (int) $disk->size($f);
            }

            return $sum;
        });
    }

    public static function storage(string $tenantId): array
    {
        $limit = self::storageLimit($tenantId);
        $used = self::storageUsed($tenantId);

        return ['used' => $used, 'limit' => $limit, 'percent' => $limit ? min(100, round($used * 100 / $limit, 1)) : null];
    }

    /** Recusa o arquivo que passaria do limite do plano. */
    public static function assertRoom(string $tenantId, int $bytes): void
    {
        $limit = self::storageLimit($tenantId);
        if ($limit !== null && self::storageUsed($tenantId) + $bytes > $limit) {
            throw new DataException('O espaço para documentos de Segurança do Trabalho do seu plano acabou ('.round($limit / 1048576).' MB). Apague arquivos antigos ou fale com o suporte para ampliar.', 413, 'storage_full');
        }
    }

    /** Depois de gravar ou apagar: soma o arquivo novo sem varrer a pasta de novo. */
    public static function added(string $tenantId, int $bytes): void
    {
        if (Cache::has('sst-storage:'.$tenantId)) {
            Cache::put('sst-storage:'.$tenantId, self::storageUsed($tenantId) + $bytes, 600);
        }
    }

    public static function forget(string $tenantId): void
    {
        Cache::forget('sst-storage:'.$tenantId);
    }
}
