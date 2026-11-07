<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use App\Support\MediaStorage;
use App\Support\Settings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Governança e ciclo de vida dos dados: apaga, em lotes pequenos (chunkById de 1000) e sem travar as
 * tabelas, o que passou do prazo de retenção.
 *
 * Prazos (dias, 0 = guardar para sempre), na ordem de prioridade: empresa › plano › padrão do sistema.
 *  - media:    arquivos das conversas. A mensagem continua, com o aviso "Mídia expirada pela política
 *              de retenção" no lugar do arquivo.
 *  - messages: mensagens de atendimentos já fechados (atendimentos abertos nunca perdem mensagens).
 *  - webhook_logs e failed_jobs: só do sistema.
 */
class DataRetention
{
    public const CHUNK = 1000;

    public const KINDS = ['media', 'messages'];

    /** Prazos efetivos de uma empresa. */
    public function policyFor(string $tenantId, ?string $planId = null): array
    {
        $s = Settings::all();
        $o = (array) ($s['retention_overrides'] ?? []);
        $policy = ['media' => (int) $s['retention_media_days'], 'messages' => (int) $s['retention_messages_days']];
        foreach ([$o['plans'][$planId ?? ''] ?? null, $o['tenants'][$tenantId] ?? null] as $layer) {
            foreach (self::KINDS as $k) {
                if (is_array($layer) && isset($layer[$k]) && $layer[$k] !== '' && $layer[$k] !== null) {
                    $policy[$k] = max(0, (int) $layer[$k]);
                }
            }
        }

        return $policy;
    }

    /**
     * Roda a limpeza completa. $emergency encurta os prazos de logs (guardião com disco cheio), mas
     * nunca apaga conversas sem política configurada.
     *
     * @return array<string, int>
     */
    public function run(bool $emergency = false, ?callable $progress = null): array
    {
        $out = ['media' => 0, 'messages' => 0, 'webhook_logs' => 0, 'failed_jobs' => 0, 'sessions' => 0, 'tokens' => 0];
        $say = $progress ?? fn () => null;

        foreach (DB::table('tenants')->select('id', 'plan_id')->orderBy('id')->cursor() as $t) {
            $p = $this->policyFor($t->id, $t->plan_id);
            if ($p['media'] > 0) {
                $out['media'] += $this->pruneMedia($t->id, $p['media']);
            }
            if ($p['messages'] > 0) {
                $out['messages'] += $this->pruneMessages($t->id, $p['messages']);
            }
        }
        $say("Mídias expiradas: {$out['media']} · mensagens antigas: {$out['messages']}");

        $s = Settings::all();
        $webhookDays = $emergency ? min(7, max(1, (int) $s['retention_webhook_logs_days'] ?: 7)) : (int) $s['retention_webhook_logs_days'];
        $failedDays = $emergency ? min(3, max(1, (int) $s['retention_failed_jobs_days'] ?: 3)) : (int) $s['retention_failed_jobs_days'];
        if ($webhookDays > 0) {
            // Só os já processados: um webhook com erro ainda pode ser reenviado pela tela
            $out['webhook_logs'] = $this->deleteChunked('webhook_logs', fn ($q) => $q->where('created_at', '<', now()->utc()->subDays($webhookDays))->where('status', 'processed'));
        }
        if ($failedDays > 0) {
            $out['failed_jobs'] = $this->deleteChunked('failed_jobs', fn ($q) => $q->where('failed_at', '<', now()->subDays($failedDays)));
        }
        $out['sessions'] = $this->gcSessions();
        $out['tokens'] = $this->gcTokens();
        $say('Logs e sessões: '.json_encode(array_diff_key($out, ['media' => 1, 'messages' => 1])));

        Cache::put('omniflow:retention:last', ['at' => now()->toIso8601String(), 'result' => $out, 'emergency' => $emergency], now()->addDays(30));

        return $out;
    }

    /** Apaga os arquivos e marca as mensagens com "mídia expirada". */
    public function pruneMedia(string $tenantId, int $days): int
    {
        $count = 0;
        $limit = now()->utc()->subDays($days)->format('Y-m-d H:i:s.u');
        DB::table('messages')
            ->join('tickets', 'tickets.id', '=', 'messages.ticket_id')
            ->where('tickets.tenant_id', $tenantId)
            ->whereNotNull('messages.media_url')
            ->where('messages.created_at', '<', $limit)
            ->select('messages.id', 'messages.media_url', 'messages.payload')
            ->chunkById(self::CHUNK, function ($rows) use (&$count) {
                foreach ($rows as $m) {
                    try {
                        if ($path = MediaStorage::localPath($m->media_url)) {
                            MediaStorage::disk()->delete($path);
                        }
                    } catch (Throwable $e) {
                        Log::info('Mídia não apagada', ['message_id' => $m->id, 'error' => $e->getMessage()]);
                    }
                    $payload = json_decode((string) $m->payload, true) ?: [];
                    DB::table('messages')->where('id', $m->id)->update([
                        'media_url' => null,
                        'payload' => json_encode($payload + ['media_expired' => true, 'media_expired_at' => now()->utc()->toIso8601String()]),
                    ]);
                    $count++;
                }
            }, 'messages.id', 'id');

        return $count;
    }

    /** Mensagens de atendimentos fechados mais antigas que o prazo (as mídias delas também saem). */
    public function pruneMessages(string $tenantId, int $days): int
    {
        $count = 0;
        $limit = now()->utc()->subDays($days)->format('Y-m-d H:i:s.u');
        DB::table('messages')
            ->join('tickets', 'tickets.id', '=', 'messages.ticket_id')
            ->where('tickets.tenant_id', $tenantId)
            ->where('tickets.status', 'closed')
            ->where('messages.created_at', '<', $limit)
            ->select('messages.id', 'messages.media_url')
            ->chunkById(self::CHUNK, function ($rows) use (&$count) {
                foreach ($rows as $m) {
                    if ($m->media_url && ($path = MediaStorage::localPath($m->media_url))) {
                        try {
                            MediaStorage::disk()->delete($path);
                        } catch (Throwable) {
                        }
                    }
                }
                $count += DB::table('messages')->whereIn('id', $rows->pluck('id'))->delete();
            }, 'messages.id', 'id');

        return $count;
    }

    /** Sessões expiradas do login (driver database). */
    public function gcSessions(): int
    {
        if (config('session.driver') !== 'database') {
            return 0;
        }
        $before = now()->subMinutes(max((int) config('session.lifetime', 120), 60 * 24 * 30))->getTimestamp();

        return $this->deleteChunked('sessions', fn ($q) => $q->where('last_activity', '<', $before), 'id');
    }

    /** Tokens de API revogados há mais de 30 dias e links de senha vencidos. */
    public function gcTokens(): int
    {
        $n = 0;
        try {
            $n += $this->deleteChunked('api_tokens', fn ($q) => $q->whereNotNull('revoked_at')->where('revoked_at', '<', now()->utc()->subDays(30)));
        } catch (Throwable) {
        }
        try {
            $n += DB::table('password_reset_tokens')->where('created_at', '<', now()->subDay())->delete();
        } catch (Throwable) {
        }

        return $n;
    }

    /** Apaga em lotes de 1000 pelo id (não trava a tabela nem enche o log de transações). */
    private function deleteChunked(string $table, callable $where, string $key = 'id'): int
    {
        $total = 0;
        do {
            $ids = $where(DB::table($table))->orderBy($key)->limit(self::CHUNK)->pluck($key);
            if ($ids->isEmpty()) {
                break;
            }
            $total += DB::table($table)->whereIn($key, $ids)->delete();
        } while ($ids->count() === self::CHUNK);

        return $total;
    }
}
