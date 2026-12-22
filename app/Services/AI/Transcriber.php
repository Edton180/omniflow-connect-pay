<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Store;
use App\Support\MediaStorage;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Transcrição de áudio com a chave de IA da própria empresa (Configurações › IA):
 * OpenAI ou Groq, os provedores com API de áudio. O texto fica em payload.transcription.
 * Só transcreve arquivos guardados neste servidor (as mídias recebidas já são copiadas para cá).
 */
class Transcriber
{
    /** Provedor → [endpoint, modelo], na ordem de preferência. */
    public const PROVIDERS = [
        'openai' => ['https://api.openai.com/v1/audio/transcriptions', 'gpt-transcribe'],
        'groq' => ['https://api.groq.com/openai/v1/audio/transcriptions', 'whisper-large-v3-turbo'],
    ];

    /** Limite de arquivo das duas APIs. */
    public const MAX_BYTES = 25 * 1024 * 1024;

    /** Segundos de espera pela API: menor que o retry_after da fila (90 s), para o job não rodar em dobro. */
    public const TIMEOUT = 60;

    /** Código das falhas que vale repetir (rede, limite de uso, erro do provedor). */
    public const TEMPORARY = 503;

    public static function isAudio(array $message): bool
    {
        return str_starts_with(strtolower((string) ($message['media_type'] ?? '')), 'audio') && ! empty($message['media_url']);
    }

    /** Empresa com chave ativa de um provedor que transcreve. */
    public static function available(string $tenantId): bool
    {
        return self::key($tenantId) !== null;
    }

    /** Transcreve, grava na mensagem e devolve o texto. */
    public function transcribe(array $message): string
    {
        if (! self::isAudio($message)) {
            throw new RuntimeException('Esta mensagem não é um áudio.');
        }
        $tenantId = (string) DB::table('tickets')->where('id', $message['ticket_id'])->value('tenant_id');
        [$provider, $key] = self::key($tenantId) ?? throw new RuntimeException('Cadastre uma chave da OpenAI ou da Groq em Configurações › IA para transcrever áudios.');
        $path = MediaStorage::localPath($message['media_url']);
        if (! $path) {
            throw new RuntimeException('O arquivo do áudio não está mais neste servidor.');
        }
        $disk = MediaStorage::disk();
        if ($disk->size($path) > self::MAX_BYTES) {
            throw new RuntimeException('Áudio grande demais para transcrever (limite de 25 MB).');
        }
        [$url, $model] = self::PROVIDERS[$provider];
        try {
            $res = Http::timeout(self::TIMEOUT)->withToken($key)
                ->attach('file', $disk->get($path), basename($path))
                ->post($url, ['model' => $model]);
        } catch (ConnectionException) {
            throw new RuntimeException('A IA demorou para responder. Tente de novo.', self::TEMPORARY);
        }
        if (! $res->successful()) {
            // 429 e 5xx passam; 4xx (chave errada, arquivo inválido) não adianta repetir
            $code = ($res->status() === 429 || $res->serverError()) ? self::TEMPORARY : 0;
            throw new RuntimeException('A IA não conseguiu transcrever: '.mb_substr((string) ($res->json('error.message') ?? $res->status()), 0, 200), $code);
        }
        $text = trim((string) $res->json('text'));
        $payload = is_array($message['payload'] ?? null) ? $message['payload'] : (json_decode((string) ($message['payload'] ?? ''), true) ?: []);
        Store::system()->update('messages', $message['id'], ['payload' => $payload + ['transcription' => [
            'text' => $text, 'provider' => $provider, 'at' => now()->utc()->format('Y-m-d\TH:i:s\Z'),
        ]]]);

        return $text;
    }

    /** @return array{0: string, 1: string}|null */
    private static function key(string $tenantId): ?array
    {
        $rows = DB::table('ai_configs')->where('tenant_id', $tenantId)->where('is_active', true)
            ->whereIn('provider', array_keys(self::PROVIDERS))->pluck('api_key_encrypted', 'provider');
        foreach (array_keys(self::PROVIDERS) as $provider) {
            if ($key = AiProviders::key($rows[$provider] ?? null)) {
                return [$provider, $key];
            }
        }

        return null;
    }
}
