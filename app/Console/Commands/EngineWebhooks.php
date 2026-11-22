<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\GoEngineBridge;
use Illuminate\Console\Command;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Processa os webhooks que o motor em Go recebeu e guardou na fila do Redis.
 * Cada um é refeito como a chamada original para /api/webhooks/..., então a conferência
 * de segredo e assinatura de cada canal e gateway continua exatamente a mesma.
 */
class EngineWebhooks extends Command
{
    protected $signature = 'engine:webhooks {--segundos=55 : Tempo máximo nesta rodada} {--max=0 : Para depois de N webhooks (0 = sem limite)}';

    protected $description = 'Processa a fila de webhooks recebidos pelo motor em Go';

    /** Tentativas antes de mandar o webhook para a lista de falhas (omniflow:webhooks:failed). */
    public const MAX_ATTEMPTS = 5;

    public const FAILED = 'omniflow:webhooks:failed';

    private const PATH = '#^(evolution-go|whatsapp-bob|n8n|canais|pagamentos)(/[A-Za-z0-9-]{1,128}){0,2}$#';

    public function handle(Kernel $kernel): int
    {
        if (! GoEngineBridge::enabled()) {
            $this->line('Motor em Go desligado (OMNIFLOW_ENGINE_ENABLED).');

            return self::SUCCESS;
        }
        $deadline = microtime(true) + max(1, (int) $this->option('segundos'));
        $max = max(0, (int) $this->option('max'));
        $done = 0;
        while (microtime(true) < $deadline && ($max === 0 || $done < $max)) {
            try {
                $wait = max(1, min(5, (int) ceil($deadline - microtime(true))));
                $item = GoEngineBridge::redis()->brpop([GoEngineBridge::WEBHOOKS], $wait);
            } catch (Throwable $e) {
                $this->error('Redis indisponível: '.$e->getMessage());

                return self::FAILURE;
            }
            if (! $item) {
                continue;
            }
            $raw = is_array($item) ? ($item[1] ?? null) : null;
            if (is_string($raw)) {
                $this->process($kernel, $raw);
                $done++;
            }
        }
        if ($done > 0 || $this->output->isVerbose()) {
            $this->info("{$done} webhook(s) processado(s).");
        }

        return self::SUCCESS;
    }

    /**
     * Processa um item da fila. Falha passageira (5xx, 429 ou erro no processamento) volta para o
     * fim da fila; depois de MAX_ATTEMPTS vai para a lista de falhas, sem se perder.
     */
    public function process(Kernel $kernel, string $raw): int
    {
        $status = $this->replay($kernel, $raw);
        if ($status < 500 && $status !== 429) {
            return $status;
        }
        $env = json_decode($raw, true);
        if (! is_array($env)) {
            return $status;
        }
        $env['attempts'] = (int) ($env['attempts'] ?? 0) + 1;
        $env['last_status'] = $status;
        try {
            $redis = GoEngineBridge::redis();
            if ($env['attempts'] >= self::MAX_ATTEMPTS) {
                $redis->lpush(self::FAILED, json_encode($env));
                $redis->ltrim(self::FAILED, 0, 999);
                Log::error('engine:webhooks: webhook desistido depois de '.self::MAX_ATTEMPTS." tentativas ({$env['path']}, HTTP {$status})");
            } else {
                // LPUSH: volta para o fim da fila (o BRPOP tira pela outra ponta)
                $redis->lpush(GoEngineBridge::WEBHOOKS, json_encode($env));
            }
        } catch (Throwable $e) {
            Log::error('engine:webhooks: não deu para devolver o webhook à fila: '.$e->getMessage());
        }

        return $status;
    }

    /** Refaz a chamada original. Devolve o código HTTP (0 quando o item é inválido). */
    public function replay(Kernel $kernel, string $raw): int
    {
        $env = json_decode($raw, true);
        $path = is_array($env) ? (string) ($env['path'] ?? '') : '';
        if (! preg_match(self::PATH, $path)) {
            Log::warning('engine:webhooks: item inválido descartado');

            return 0;
        }
        $method = strtoupper((string) ($env['method'] ?? 'POST'));
        $query = (string) ($env['query'] ?? '');
        $body = base64_decode((string) ($env['body'] ?? ''), true);
        $server = ['REMOTE_ADDR' => filter_var($env['ip'] ?? '', FILTER_VALIDATE_IP) ?: '127.0.0.1'];
        foreach ((array) ($env['headers'] ?? []) as $name => $values) {
            $key = strtoupper(str_replace('-', '_', (string) $name));
            $value = implode(', ', array_map('strval', (array) $values));
            $server[in_array($key, ['CONTENT_TYPE', 'CONTENT_LENGTH'], true) ? $key : 'HTTP_'.$key] = $value;
        }
        unset($server['CONTENT_LENGTH']);
        $uri = '/api/webhooks/'.$path.($query !== '' ? '?'.$query : '');

        try {
            $request = Request::create($uri, in_array($method, ['GET', 'POST'], true) ? $method : 'POST', [], [], [], $server, $body === false ? '' : $body);
            $response = $kernel->handle($request);
            $kernel->terminate($request, $response);
            $status = $response->getStatusCode();
            if ($status >= 500) {
                Log::warning("engine:webhooks: {$path} respondeu {$status}");
            }

            return $status;
        } catch (Throwable $e) {
            Log::error('engine:webhooks: '.$e->getMessage());

            return 500;
        }
    }
}
