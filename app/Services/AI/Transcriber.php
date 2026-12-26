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
        $text = trim((string) ($this->send($provider, $key, $disk->get($path), basename($path))['text'] ?? ''));
        $payload = is_array($message['payload'] ?? null) ? $message['payload'] : (json_decode((string) ($message['payload'] ?? ''), true) ?: []);
        Store::system()->update('messages', $message['id'], ['payload' => $payload + ['transcription' => [
            'text' => $text, 'provider' => $provider, 'at' => now()->utc()->format('Y-m-d\TH:i:s\Z'),
        ]]]);

        return $text;
    }

    /**
     * Transcreve a gravação de uma ligação. WAV estéreo de 16 bits (contato à esquerda, atendente à
     * direita): cada lado é transcrito à parte e os trechos voltam em ordem, com quem falou.
     * Áudio mono ou em outro formato vira um trecho só, sem separar quem falou.
     *
     * @return list<array{speaker: string|null, text: string, start: float}>
     */
    public function transcribeCall(string $tenantId, string $audio, string $filename = 'ligacao.wav'): array
    {
        [$provider, $key] = self::key($tenantId) ?? throw new RuntimeException('Cadastre uma chave da OpenAI ou da Groq em Configurações › IA para transcrever.');
        $wav = self::parseWav($audio);
        if (! $wav || $wav['channels'] !== 2 || $wav['bits'] !== 16) {
            if (strlen($audio) > self::MAX_BYTES) {
                throw new RuntimeException('Áudio grande demais para transcrever (limite de 25 MB).');
            }
            $text = trim((string) ($this->send($provider, $key, $audio, $filename)['text'] ?? ''));

            return $text === '' ? [] : [['speaker' => null, 'text' => $text, 'start' => 0.0]];
        }
        $lines = [];
        foreach (['contact' => 0, 'agent' => 1] as $speaker => $channel) {
            $pcm = self::channel($wav['data'], $channel);
            // Pedaços de até 10 min (mono 16 kHz ≈ 19 MB), abaixo do limite das APIs
            $chunk = $wav['rate'] * 2 * 600;
            for ($offset = 0; $offset < strlen($pcm); $offset += $chunk) {
                $part = substr($pcm, $offset, $chunk);
                if (self::silent($part)) {
                    continue;
                }
                $base = $offset / ($wav['rate'] * 2);
                $res = $this->send($provider, $key, self::wavMono($part, $wav['rate']), $speaker.'.wav', true);
                $segments = (array) ($res['segments'] ?? []);
                if (! $segments) {
                    $segments = [['start' => 0, 'text' => (string) ($res['text'] ?? '')]];
                }
                foreach ($segments as $seg) {
                    $text = trim((string) ($seg['text'] ?? ''));
                    if ($text !== '') {
                        $lines[] = ['speaker' => $speaker, 'text' => $text, 'start' => round($base + (float) ($seg['start'] ?? 0), 2)];
                    }
                }
            }
        }
        usort($lines, fn ($a, $b) => $a['start'] <=> $b['start']);

        return $lines;
    }

    /** Envia o áudio ao provedor; com $segments pede os trechos com o tempo de cada um. */
    private function send(string $provider, string $key, string $contents, string $filename, bool $segments = false): array
    {
        [$url, $model] = self::PROVIDERS[$provider];
        $form = ['model' => $model];
        if ($segments && $provider === 'groq') {
            // Whisper devolve os trechos com o tempo; o modelo da OpenAI só devolve o texto
            $form += ['response_format' => 'verbose_json', 'timestamp_granularities[]' => 'segment'];
        }
        try {
            $res = Http::timeout(self::TIMEOUT)->withToken($key)
                ->attach('file', $contents, $filename)
                ->post($url, $form);
        } catch (ConnectionException) {
            throw new RuntimeException('A IA demorou para responder. Tente de novo.', self::TEMPORARY);
        }
        if (! $res->successful()) {
            // 429 e 5xx passam; 4xx (chave errada, arquivo inválido) não adianta repetir
            $code = ($res->status() === 429 || $res->serverError()) ? self::TEMPORARY : 0;
            throw new RuntimeException('A IA não conseguiu transcrever: '.mb_substr((string) ($res->json('error.message') ?? $res->status()), 0, 200), $code);
        }

        return (array) $res->json();
    }

    /** Lê o cabeçalho de um WAV PCM: canais, taxa, bits e os dados. */
    public static function parseWav(string $bin): ?array
    {
        if (strlen($bin) < 44 || substr($bin, 0, 4) !== 'RIFF' || substr($bin, 8, 4) !== 'WAVE') {
            return null;
        }
        $fmt = null;
        for ($pos = 12; $pos + 8 <= strlen($bin);) {
            $id = substr($bin, $pos, 4);
            $size = unpack('V', substr($bin, $pos + 4, 4))[1];
            if ($id === 'fmt ') {
                $fmt = unpack('vformat/vchannels/Vrate/Vbyterate/valign/vbits', substr($bin, $pos + 8, 16));
            } elseif ($id === 'data' && $fmt && $fmt['format'] === 1) {
                return ['channels' => $fmt['channels'], 'rate' => $fmt['rate'], 'bits' => $fmt['bits'], 'data' => substr($bin, $pos + 8, $size)];
            }
            $pos += 8 + $size + ($size % 2);
        }

        return null;
    }

    /** Um canal de um PCM estéreo de 16 bits. */
    private static function channel(string $data, int $channel): string
    {
        $out = '';
        foreach (str_split($data, 64000) as $block) {
            $samples = array_values(unpack('v*', $block));
            $out .= pack('v*', ...array_column(array_chunk($samples, 2), $channel));
        }

        return $out;
    }

    /** Sem fala: nenhuma amostra passa de ~1,5% do volume máximo. */
    private static function silent(string $pcm): bool
    {
        foreach (str_split($pcm, 32000) as $block) {
            foreach (unpack('s*', $block) as $v) {
                if (abs($v) > 500) {
                    return false;
                }
            }
        }

        return true;
    }

    public static function wavMono(string $pcm, int $rate): string
    {
        $len = strlen($pcm);

        return 'RIFF'.pack('V', 36 + $len).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, $rate, $rate * 2, 2, 16).'data'.pack('V', $len).$pcm;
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
