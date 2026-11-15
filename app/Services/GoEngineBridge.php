<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;
use Throwable;

/**
 * Ponte entre o Laravel e o motor em Go (infra/omniflow-engine).
 *
 * - publish(): eventos em tempo real para o WebSocket (Redis omniflow:events)
 * - token(): token do navegador para abrir /ws (assinado com a chave derivada da APP_KEY)
 * - campaignControl(): iniciar, pausar, retomar e cancelar campanhas na hora
 * - aiComplete(): IA pelos 8 provedores com reserva automática
 * - verify(): confere a assinatura das chamadas que o motor faz para /api/engine/*
 *
 * Tudo tem volta: sem o motor ou sem Redis, cada método devolve falso/nulo e o chamador segue o
 * caminho de antes (consulta periódica, agendador, chamada direta à IA).
 */
class GoEngineBridge
{
    public const EVENTS = 'omniflow:events';

    public const CONTROL = 'omniflow:campaigns:control';

    public const WEBHOOKS = 'omniflow:webhooks:queue';

    public const HEARTBEAT = 'omniflow:engine:heartbeat';

    /** Chave do motor: HMAC-SHA256("omniflow-engine", APP_KEY). Igual a auth.DeriveKey no Go. */
    public static function key(): string
    {
        $appKey = (string) config('app.key');
        $raw = str_starts_with($appKey, 'base64:') ? (base64_decode(substr($appKey, 7), true) ?: $appKey) : $appKey;

        return hash_hmac('sha256', 'omniflow-engine', $raw, true);
    }

    /** Ligado na configuração e com cliente Redis disponível no PHP. */
    public static function enabled(): bool
    {
        if (! config('omniflow.engine.enabled')) {
            return false;
        }
        $client = config('database.redis.client', 'phpredis');

        return $client === 'phpredis' ? extension_loaded('redis') : class_exists(\Predis\Client::class);
    }

    /** O motor está rodando (batimento no Redis nos últimos 30 s). */
    public static function alive(): bool
    {
        if (! self::enabled()) {
            return false;
        }

        return (bool) Cache::store('array')->remember('engine.alive', 5, fn () => self::status() !== null);
    }

    /** Situação publicada pelo motor (conexões, campanhas, webhooks, IA) ou null se fora do ar. */
    public static function status(): ?array
    {
        if (! self::enabled()) {
            return null;
        }
        try {
            $raw = self::redis()->get(self::HEARTBEAT);

            return $raw ? (json_decode((string) $raw, true) ?: null) : null;
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * Manda um evento para os navegadores da empresa (ou só para alguns usuários).
     * Nunca lança erro: tempo real é complemento, a gravação principal já aconteceu.
     */
    public static function publish(?string $tenantId, string $type, array $payload, ?string $userId = null, array $userIds = []): bool
    {
        if (! self::enabled()) {
            return false;
        }
        $event = array_filter([
            'tenant_id' => $tenantId,
            'user_id' => $userId,
            'user_ids' => array_values($userIds),
            'type' => $type,
        ], fn ($v) => $v !== null && $v !== []) + ['payload' => $payload];
        try {
            self::redis()->publish(self::EVENTS, json_encode($event, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR));

            return true;
        } catch (Throwable $e) {
            self::warnOnce('publish', $e);

            return false;
        }
    }

    /** Comando para a campanha: start, resume, pause ou cancel. */
    public static function campaignControl(string $campaignId, ?string $tenantId, string $action): bool
    {
        if (! self::enabled()) {
            return false;
        }
        try {
            self::redis()->publish(self::CONTROL, json_encode(['campaign_id' => $campaignId, 'tenant_id' => $tenantId, 'action' => $action]));

            return true;
        } catch (Throwable $e) {
            self::warnOnce('control', $e);

            return false;
        }
    }

    /** Token para o navegador abrir o WebSocket do motor. */
    public static function token(Viewer $viewer, ?int $ttl = null): array
    {
        $exp = time() + max(60, $ttl ?? (int) config('omniflow.engine.token_ttl', 3600));
        $payload = self::b64(json_encode([
            'uid' => (string) $viewer->id,
            'tids' => array_values(array_unique(array_map('strval', $viewer->tenantIds))),
            'sa' => $viewer->isSuperAdmin,
            'exp' => $exp,
        ]));

        return ['token' => $payload.'.'.self::b64(hash_hmac('sha256', $payload, self::key(), true)), 'expires_at' => $exp];
    }

    /** Resposta de /api/realtime/token. */
    public static function realtimeInfo(Viewer $viewer): array
    {
        if (! self::alive()) {
            return ['enabled' => false, 'mode' => 'polling'];
        }

        return ['enabled' => true, 'mode' => 'websocket', 'url' => (string) config('omniflow.engine.ws_url') ?: null] + self::token($viewer);
    }

    /**
     * IA pelo motor. Devolve null se o motor não estiver no ar (o chamador usa o PHP).
     *
     * @param  list<array{provider: string, key: string, model: ?string}>  $chain
     * @return array{text: string, provider: string, model: string, attempts: list<array>, error?: string}|null
     */
    public static function aiComplete(array $chain, string $system, string $user, int $maxTokens = 1000, float $temperature = 0.7, int $timeoutMs = 30000): ?array
    {
        if (! self::alive()) {
            return null;
        }
        $body = json_encode([
            'chain' => array_map(fn ($c) => ['provider' => $c['provider'], 'key' => $c['key'], 'model' => $c['model'] ?? null], $chain),
            'system' => $system,
            'user' => $user,
            'max_tokens' => $maxTokens,
            'temperature' => $temperature,
            'timeout_ms' => $timeoutMs,
        ], JSON_UNESCAPED_UNICODE);
        try {
            $res = Http::timeout((int) ceil($timeoutMs / 1000) * max(1, count($chain)) + 5)
                ->withHeaders(['X-Engine-Signature' => self::sign($body)])
                ->withBody($body, 'application/json')
                ->post(rtrim((string) config('omniflow.engine.url'), '/').'/internal/ai/complete');

            return $res->ok() ? $res->json() : null;
        } catch (Throwable $e) {
            self::warnOnce('ai', $e);

            return null;
        }
    }

    /** Assinatura das chamadas internas: "t=<unix>,s=<hex>". */
    public static function sign(string $body, ?int $now = null): string
    {
        $ts = (string) ($now ?? time());

        return 't='.$ts.',s='.hash_hmac('sha256', $ts.'.'.$body, self::key());
    }

    /** Confere a assinatura de uma chamada do motor (tolerância de 5 minutos). */
    public static function verify(Request $request): bool
    {
        $header = (string) $request->header('X-Engine-Signature', '');
        $parts = [];
        foreach (explode(',', $header) as $p) {
            [$k, $v] = array_pad(explode('=', trim($p), 2), 2, '');
            $parts[$k] = $v;
        }
        $ts = $parts['t'] ?? '';
        $sig = $parts['s'] ?? '';
        if (! ctype_digit($ts) || $sig === '' || abs(time() - (int) $ts) > 300) {
            return false;
        }

        return hash_equals(hash_hmac('sha256', $ts.'.'.$request->getContent(), self::key()), $sig);
    }

    public static function redis(): \Illuminate\Redis\Connections\Connection
    {
        return Redis::connection((string) config('omniflow.engine.redis_connection', 'engine'));
    }

    private static function b64(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    private static function warnOnce(string $what, Throwable $e): void
    {
        if (Cache::store('array')->add('engine.warn.'.$what, true, 60)) {
            Log::warning("Motor em Go ({$what}): {$e->getMessage()}");
        }
    }
}
