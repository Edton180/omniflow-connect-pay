<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Services\GoEngineBridge;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Chamada direta aos provedores de IA com a chave cadastrada pela empresa em
 * Chatbot › Provedores de IA (tabela ai_configs), com cadeia de reserva.
 */
class AiProviders
{
    public const PROVIDERS = ['openai', 'google', 'anthropic', 'xai', 'deepseek', 'mistral', 'cohere', 'groq'];

    public const DEFAULT_MODELS = [
        'openai' => 'gpt-4.1-mini',
        'google' => 'gemini-2.5-flash',
        'anthropic' => 'claude-sonnet-5-5',
        'xai' => 'grok-3-mini',
        'deepseek' => 'deepseek-chat',
        'mistral' => 'mistral-small-latest',
        'cohere' => 'command-r',
        'groq' => 'llama-3.3-70b-versatile',
    ];

    private const OPENAI_COMPATIBLE = [
        'openai' => 'https://api.openai.com/v1/chat/completions',
        'xai' => 'https://api.x.ai/v1/chat/completions',
        'deepseek' => 'https://api.deepseek.com/v1/chat/completions',
        'mistral' => 'https://api.mistral.ai/v1/chat/completions',
        'groq' => 'https://api.groq.com/openai/v1/chat/completions',
    ];

    /** "ext:openai/gpt-4.1-mini" → ['openai', 'gpt-4.1-mini'] */
    public static function parseModel(?string $id): array
    {
        if (! $id) {
            return [null, null];
        }
        $clean = preg_replace('/^ext:/', '', $id);
        if (! str_contains($clean, '/')) {
            return [null, $clean];
        }
        [$provider, $model] = explode('/', $clean, 2);

        return [in_array($provider, self::PROVIDERS, true) ? $provider : null, $model];
    }

    /** Chave guardada (aceita texto puro ou criptografada com a APP_KEY). */
    public static function key(?string $stored): ?string
    {
        if (! $stored) {
            return null;
        }
        try {
            return Crypt::decryptString($stored);
        } catch (DecryptException) {
            return $stored;
        }
    }

    /** Envia o prompt e devolve o texto. */
    /** Chama o provedor e registra uso (sucesso, tempo, erro) em ai_usage_logs. */
    public function call(string $provider, string $apiKey, ?string $model, string $system, string $user, int $maxTokens = 1000, float $temperature = 0.7, int $timeout = 30, array $meta = []): string
    {
        $model = $model ?: (self::DEFAULT_MODELS[$provider] ?? null);
        $start = hrtime(true);
        $error = null;
        try {
            return $this->request($provider, $apiKey, $model, $system, $user, $maxTokens, $temperature, $timeout);
        } catch (\Throwable $e) {
            $error = $e->getMessage();
            throw $e;
        } finally {
            try {
                \Illuminate\Support\Facades\DB::table('ai_usage_logs')->insert([
                    'tenant_id' => $meta['tenant_id'] ?? null,
                    'shared_key' => ! empty($meta['shared']),
                    'provider' => mb_substr($provider, 0, 40),
                    'model' => $model ? mb_substr($model, 0, 120) : null,
                    'success' => $error === null,
                    'duration_ms' => (int) ((hrtime(true) - $start) / 1_000_000),
                    'error' => $error ? mb_substr($error, 0, 500) : null,
                    'created_at' => now()->utc(),
                ]);
            } catch (\Throwable) {
                // o registro de uso nunca impede a resposta
            }
        }
    }

    private function request(string $provider, string $apiKey, ?string $model, string $system, string $user, int $maxTokens, float $temperature, int $timeout): string
    {
        $http = Http::timeout($timeout)->connectTimeout(10)->acceptJson();

        try {
            if (isset(self::OPENAI_COMPATIBLE[$provider])) {
                $res = $http->withToken($apiKey)->post(self::OPENAI_COMPATIBLE[$provider], [
                    'model' => $model,
                    'messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $user]],
                    'max_tokens' => $maxTokens,
                    'temperature' => $temperature,
                ]);
                $this->check($provider, $res);

                return (string) ($res->json('choices.0.message.content') ?? '');
            }
            if ($provider === 'google') {
                $res = $http->withHeaders(['x-goog-api-key' => $apiKey])->post('https://generativelanguage.googleapis.com/v1beta/models/'.rawurlencode($model).':generateContent', [
                    'systemInstruction' => ['parts' => [['text' => $system]]],
                    'contents' => [['role' => 'user', 'parts' => [['text' => $user]]]],
                    'generationConfig' => ['maxOutputTokens' => $maxTokens, 'temperature' => $temperature],
                ]);
                $this->check($provider, $res);

                return implode('', array_map(fn ($p) => $p['text'] ?? '', (array) $res->json('candidates.0.content.parts', [])));
            }
            if ($provider === 'anthropic') {
                $res = $http->withHeaders(['x-api-key' => $apiKey, 'anthropic-version' => '2023-06-01'])->post('https://api.anthropic.com/v1/messages', [
                    'model' => $model,
                    'system' => $system,
                    'messages' => [['role' => 'user', 'content' => $user]],
                    'max_tokens' => $maxTokens,
                ]);
                $this->check($provider, $res);

                return implode('', array_map(fn ($b) => ($b['type'] ?? '') === 'text' ? $b['text'] : '', (array) $res->json('content', [])));
            }
            if ($provider === 'cohere') {
                $res = $http->withToken($apiKey)->post('https://api.cohere.com/v2/chat', [
                    'model' => $model,
                    'messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $user]],
                    'max_tokens' => $maxTokens,
                    'temperature' => $temperature,
                ]);
                $this->check($provider, $res);

                return (string) ($res->json('message.content.0.text') ?? '');
            }
        } catch (ConnectionException $e) {
            throw new RuntimeException("{$provider}: não foi possível conectar ({$e->getMessage()})");
        }

        throw new RuntimeException("Provedor de IA não suportado: {$provider}");
    }

    private function check(string $provider, $res): void
    {
        if ($res->failed()) {
            $msg = $res->json('error.message') ?? $res->json('message') ?? $res->body();
            throw new RuntimeException("{$provider} [{$res->status()}]: ".mb_substr(is_string($msg) ? $msg : json_encode($msg), 0, 300));
        }
    }

    /**
     * Ordem de tentativa: modelo escolhido (ou provedor preferido), modelo de
     * reserva e, por fim, os demais provedores com chave ativa.
     *
     * @return array<int, array{provider: string, key: string, model: ?string}>
     */
    public function chain(string $tenantId, ?string $preferredModel = null, ?string $preferredProvider = null, ?string $fallbackModel = null): array
    {
        $keys = [];
        foreach (DB::table('ai_configs')->where('tenant_id', $tenantId)->where('is_active', true)->get(['provider', 'api_key_encrypted']) as $row) {
            if (in_array($row->provider, self::PROVIDERS, true) && ($k = self::key($row->api_key_encrypted))) {
                $keys[$row->provider] = $k;
            }
        }
        // Chaves do sistema (Super admin › IA global): só para os provedores sem chave própria da empresa
        $shared = [];
        if (self::sharedAvailable($tenantId)) {
            foreach (self::sharedKeys() as $provider => $k) {
                if (empty($keys[$provider])) {
                    $keys[$provider] = $k;
                    $shared[$provider] = true;
                }
            }
        }
        $chain = [];
        $add = function (?string $provider, ?string $model) use (&$chain, $keys, $shared, $tenantId) {
            if (! $provider || empty($keys[$provider])) {
                return;
            }
            foreach ($chain as $c) {
                if ($c['provider'] === $provider && $c['model'] === $model) {
                    return;
                }
            }
            $chain[] = ['provider' => $provider, 'key' => $keys[$provider], 'model' => $model, 'shared' => ! empty($shared[$provider]), 'tenant_id' => $tenantId];
        };
        [$p, $m] = self::parseModel($preferredModel);
        $add($p, $m);
        if ($preferredProvider && in_array($preferredProvider, self::PROVIDERS, true)) {
            $add($preferredProvider, $p === $preferredProvider ? $m : null);
        }
        [$fp, $fm] = self::parseModel($fallbackModel);
        $add($fp, $fm);
        foreach (array_keys($keys) as $provider) {
            $add($provider, null);
        }

        return $chain;
    }

    /** Tenta cada provedor até um responder. @return array{text: string, provider: string, model: string} */
    public function withFallback(array $chain, string $system, string $user, int $maxTokens = 1000, float $temperature = 0.7): array
    {
        if (! $chain) {
            throw new RuntimeException(self::sharedEnabled() && self::sharedKeys() && ! self::sharedAvailable($chain[0]['tenant_id'] ?? null)
                ? 'O limite mensal de uso da IA do sistema foi atingido. Cadastre a chave própria em Chatbot › Provedores de IA.'
                : 'Nenhum provedor de IA configurado. Cadastre uma chave em Chatbot › Provedores de IA.');
        }
        // Motor em Go no ar: ele tenta os provedores (tempo limite por tentativa) sem prender o PHP
        $viaEngine = GoEngineBridge::aiComplete($chain, $system, $user, $maxTokens, $temperature, 30000);
        if (is_array($viaEngine)) {
            $this->logEngineAttempts($chain, (array) ($viaEngine['attempts'] ?? []));
            if (empty($viaEngine['error']) && isset($viaEngine['text'], $viaEngine['provider'])) {
                $used = collect($chain)->firstWhere('provider', $viaEngine['provider']) ?? [];

                return ['text' => (string) $viaEngine['text'], 'provider' => (string) $viaEngine['provider'], 'model' => (string) ($viaEngine['model'] ?? ''), 'shared' => ! empty($used['shared'])];
            }
            throw new RuntimeException((string) ($viaEngine['error'] ?? 'Nenhum provedor de IA respondeu.'));
        }

        $errors = [];
        foreach ($chain as $c) {
            try {
                $text = $this->call($c['provider'], $c['key'], $c['model'], $system, $user, $maxTokens, $temperature, 30, $c);

                return ['text' => $text, 'provider' => $c['provider'], 'model' => $c['model'] ?: self::DEFAULT_MODELS[$c['provider']], 'shared' => ! empty($c['shared'])];
            } catch (RuntimeException $e) {
                $errors[] = $e->getMessage();
            }
        }
        throw new RuntimeException(implode(' | ', $errors));
    }

    /** Registra em ai_usage_logs cada tentativa feita pelo motor em Go (mesmo formato de call()). */
    private function logEngineAttempts(array $chain, array $attempts): void
    {
        foreach ($attempts as $i => $a) {
            $meta = $chain[$i] ?? (collect($chain)->firstWhere('provider', $a['provider'] ?? null) ?? []);
            try {
                \Illuminate\Support\Facades\DB::table('ai_usage_logs')->insert([
                    'tenant_id' => $meta['tenant_id'] ?? null,
                    'shared_key' => ! empty($meta['shared']),
                    'provider' => mb_substr((string) ($a['provider'] ?? ''), 0, 40),
                    'model' => ! empty($a['model']) ? mb_substr((string) $a['model'], 0, 120) : null,
                    'success' => empty($a['error']),
                    'duration_ms' => (int) ($a['duration_ms'] ?? 0),
                    'error' => ! empty($a['error']) ? mb_substr((string) $a['error'], 0, 500) : null,
                    'created_at' => now()->utc(),
                ]);
            } catch (\Throwable) {
                // o registro de uso nunca impede a resposta
            }
        }
    }

    /** Configuração global definida pelo administrador do sistema. */
    public static function globalConfig(): array
    {
        $raw = \App\Support\SystemSecrets::get('global_ai_config');
        $data = $raw ? json_decode($raw, true) : null;

        return is_array($data) ? $data : [];
    }

    /** Chaves de IA do sistema, cadastradas pelo super admin (nunca voltam para a tela). */
    public static function sharedKeys(): array
    {
        $raw = \App\Support\SystemSecrets::get('global_ai_keys');
        $data = $raw ? json_decode($raw, true) : null;

        return is_array($data) ? array_filter(array_intersect_key($data, array_flip(self::PROVIDERS)), fn ($v) => is_string($v) && trim($v) !== '') : [];
    }

    /** Uso das chaves do sistema: {enabled, monthlyLimit, tenantLimits}. Separado da configuração global da tela de modelos. */
    public static function sharedConfig(): array
    {
        $raw = \App\Support\SystemSecrets::get('global_ai_shared');
        $data = $raw ? json_decode($raw, true) : null;

        return (is_array($data) ? $data : []) + ['enabled' => false, 'monthlyLimit' => 0, 'tenantLimits' => []];
    }

    public static function sharedEnabled(): bool
    {
        return ! empty(self::sharedConfig()['enabled']);
    }

    /** Limite mensal de respostas com as chaves do sistema (0 = sem limite), com valor próprio por empresa. */
    public static function sharedLimit(?string $tenantId): int
    {
        $cfg = self::sharedConfig();
        $custom = $tenantId ? ($cfg['tenantLimits'][$tenantId] ?? null) : null;

        return max(0, (int) ($custom ?? $cfg['monthlyLimit'] ?? 0));
    }

    public static function sharedUsage(?string $tenantId): int
    {
        if (! $tenantId) {
            return 0;
        }

        return DB::table('ai_usage_logs')->where('tenant_id', $tenantId)->where('shared_key', true)->where('success', true)
            ->where('created_at', '>=', now()->utc()->startOfMonth())->count();
    }

    public static function sharedAvailable(?string $tenantId): bool
    {
        if (! $tenantId || ! self::sharedEnabled()) {
            return false;
        }
        $limit = self::sharedLimit($tenantId);

        return $limit === 0 || self::sharedUsage($tenantId) < $limit;
    }
}
