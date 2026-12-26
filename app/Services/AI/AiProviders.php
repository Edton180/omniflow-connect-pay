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
        'openai' => 'gpt-6-luna',
        'google' => 'gemini-4-hydrogen',
        'anthropic' => 'claude-sonnet-5-6',
        'xai' => 'grok-4.3',
        'deepseek' => 'deepseek-flash',
        'mistral' => 'mistral-small-latest',
        'cohere' => 'command-a-03-2025',
        'groq' => 'openai/gpt-oss-20b',
    ];

    /** Versão da API da Anthropic (2026-10-21: sem temperature/top_p/top_k, que o sistema já não envia). */
    public const ANTHROPIC_VERSION = '2026-10-21';

    private const OPENAI_COMPATIBLE = [
        'openai' => 'https://api.openai.com/v1/chat/completions',
        'xai' => 'https://api.x.ai/v1/chat/completions',
        'deepseek' => 'https://api.deepseek.com/v1/chat/completions',
        'mistral' => 'https://api.mistral.ai/v1/chat/completions',
        'groq' => 'https://api.groq.com/openai/v1/chat/completions',
    ];

    /** "ext:openai/gpt-6-luna" → ['openai', 'gpt-6-luna'] */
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
            try {
                return $this->request($provider, $apiKey, $model, $system, $user, $maxTokens, $temperature, $timeout);
            } catch (RuntimeException $e) {
                // Modelo desligado pelo provedor (ex.: Gemini 2.5, GPT-4.1): usa o modelo atual do provedor
                $current = self::DEFAULT_MODELS[$provider] ?? null;
                if (! $current || $current === $model || ! self::isRetiredModelError($e->getMessage())) {
                    throw $e;
                }
                $model = $current;

                return $this->request($provider, $apiKey, $model, $system, $user, $maxTokens, $temperature, $timeout);
            }
        } catch (\Throwable $e) {
            $error = $e->getMessage();
            throw $e;
        } finally {
            try {
                DB::table('ai_usage_logs')->insert([
                    'tenant_id' => $meta['tenant_id'] ?? null,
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
                $body = [
                    'model' => $model,
                    'messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $user]],
                ];
                if ($provider === 'openai') {
                    // GPT-6 raciocina: usa max_completion_tokens e não aceita temperatura própria
                    $body['max_completion_tokens'] = $maxTokens;
                } else {
                    $body['max_tokens'] = $maxTokens;
                    $body['temperature'] = $temperature;
                }
                $res = $http->withToken($apiKey)->post(self::OPENAI_COMPATIBLE[$provider], $body);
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
                $res = $http->withHeaders(['x-api-key' => $apiKey, 'anthropic-version' => self::ANTHROPIC_VERSION])->post('https://api.anthropic.com/v1/messages', [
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

    /** Erro de modelo inexistente ou desligado (404, "model not found", "deprecated", "decommissioned"...). */
    public static function isRetiredModelError(string $message): bool
    {
        return (bool) preg_match('/\[404\]|model.{0,40}(not found|does not exist|not supported|deprecated|decommissioned|retired|no longer available)|(not_found|invalid)_model/i', $message);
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
        $chain = [];
        $add = function (?string $provider, ?string $model) use (&$chain, $keys, $tenantId) {
            if (! $provider || empty($keys[$provider])) {
                return;
            }
            foreach ($chain as $c) {
                if ($c['provider'] === $provider && $c['model'] === $model) {
                    return;
                }
            }
            $chain[] = ['provider' => $provider, 'key' => $keys[$provider], 'model' => $model, 'tenant_id' => $tenantId];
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
            throw new RuntimeException('Nenhum provedor de IA configurado. Cadastre uma chave em Chatbot › Provedores de IA.');
        }
        // Motor em Go no ar: ele tenta os provedores (tempo limite por tentativa) sem prender o PHP
        $viaEngine = GoEngineBridge::aiComplete($chain, $system, $user, $maxTokens, $temperature, 30000);
        if (is_array($viaEngine)) {
            $this->logEngineAttempts($chain, (array) ($viaEngine['attempts'] ?? []));
            if (empty($viaEngine['error']) && isset($viaEngine['text'], $viaEngine['provider'])) {
                return ['text' => (string) $viaEngine['text'], 'provider' => (string) $viaEngine['provider'], 'model' => (string) ($viaEngine['model'] ?? '')];
            }
            throw new RuntimeException((string) ($viaEngine['error'] ?? 'Nenhum provedor de IA respondeu.'));
        }

        $errors = [];
        foreach ($chain as $c) {
            try {
                $text = $this->call($c['provider'], $c['key'], $c['model'], $system, $user, $maxTokens, $temperature, 30, $c);

                return ['text' => $text, 'provider' => $c['provider'], 'model' => $c['model'] ?: self::DEFAULT_MODELS[$c['provider']]];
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
                DB::table('ai_usage_logs')->insert([
                    'tenant_id' => $meta['tenant_id'] ?? null,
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

    /** Provedores que leem imagem junto com o texto. */
    public const VISION_PROVIDERS = ['openai', 'anthropic', 'google'];

    /**
     * Texto + imagens (fotos de ambiente, atestados). Usa só os provedores da cadeia que leem imagem.
     *
     * @param  array<int, array{mime: string, data: string}>  $images  conteúdo em base64
     * @return array{text: string, provider: string, model: string}
     */
    public function vision(array $chain, string $system, string $user, array $images, int $maxTokens = 1500): array
    {
        $chain = array_values(array_filter($chain, fn ($c) => in_array($c['provider'], self::VISION_PROVIDERS, true)));
        if (! $chain) {
            throw new RuntimeException('Para ler imagens, cadastre uma chave da OpenAI, Anthropic ou Google em Chatbot › Provedores de IA.');
        }
        $errors = [];
        foreach ($chain as $c) {
            $model = $c['model'] ?: self::DEFAULT_MODELS[$c['provider']];
            $start = hrtime(true);
            $error = null;
            try {
                return ['text' => $this->visionRequest($c['provider'], $c['key'], $model, $system, $user, $images, $maxTokens), 'provider' => $c['provider'], 'model' => $model];
            } catch (ConnectionException|RuntimeException $e) {
                $errors[] = $error = $e->getMessage();
            } finally {
                try {
                    DB::table('ai_usage_logs')->insert(['tenant_id' => $c['tenant_id'] ?? null, 'provider' => $c['provider'], 'model' => mb_substr($model, 0, 120),
                        'success' => $error === null, 'duration_ms' => (int) ((hrtime(true) - $start) / 1_000_000),
                        'error' => $error ? mb_substr($error, 0, 500) : null, 'created_at' => now()->utc()]);
                } catch (\Throwable) {
                    // o registro de uso nunca impede a resposta
                }
            }
        }
        throw new RuntimeException(implode(' | ', $errors));
    }

    private function visionRequest(string $provider, string $apiKey, string $model, string $system, string $user, array $images, int $maxTokens): string
    {
        $http = Http::timeout(60)->connectTimeout(10)->acceptJson();
        if ($provider === 'openai') {
            $content = [['type' => 'text', 'text' => $user]];
            foreach ($images as $i) {
                $content[] = ['type' => 'image_url', 'image_url' => ['url' => 'data:'.$i['mime'].';base64,'.$i['data']]];
            }
            $res = $http->withToken($apiKey)->post(self::OPENAI_COMPATIBLE['openai'], ['model' => $model, 'max_completion_tokens' => $maxTokens,
                'messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $content]]]);
            $this->check($provider, $res);

            return (string) ($res->json('choices.0.message.content') ?? '');
        }
        if ($provider === 'anthropic') {
            $content = [];
            foreach ($images as $i) {
                $type = $i['mime'] === 'application/pdf' ? 'document' : 'image';
                $content[] = ['type' => $type, 'source' => ['type' => 'base64', 'media_type' => $i['mime'], 'data' => $i['data']]];
            }
            $content[] = ['type' => 'text', 'text' => $user];
            $res = $http->withHeaders(['x-api-key' => $apiKey, 'anthropic-version' => self::ANTHROPIC_VERSION])->post('https://api.anthropic.com/v1/messages', [
                'model' => $model, 'system' => $system, 'max_tokens' => $maxTokens, 'messages' => [['role' => 'user', 'content' => $content]]]);
            $this->check($provider, $res);

            return implode('', array_map(fn ($b) => ($b['type'] ?? '') === 'text' ? $b['text'] : '', (array) $res->json('content', [])));
        }
        $parts = [['text' => $user]];
        foreach ($images as $i) {
            $parts[] = ['inline_data' => ['mime_type' => $i['mime'], 'data' => $i['data']]];
        }
        $res = $http->withHeaders(['x-goog-api-key' => $apiKey])->post('https://generativelanguage.googleapis.com/v1beta/models/'.rawurlencode($model).':generateContent', [
            'systemInstruction' => ['parts' => [['text' => $system]]], 'contents' => [['role' => 'user', 'parts' => $parts]],
            'generationConfig' => ['maxOutputTokens' => $maxTokens]]);
        $this->check($provider, $res);

        return implode('', array_map(fn ($p) => $p['text'] ?? '', (array) $res->json('candidates.0.content.parts', [])));
    }
}
