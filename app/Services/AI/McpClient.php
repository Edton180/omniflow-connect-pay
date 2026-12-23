<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Services\Events\EventBus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Cliente de servidor MCP (Model Context Protocol) por HTTP: lista as ferramentas e chama uma.
 * Usado pela habilidade "Consultar servidor MCP" do agente de IA. Só endereços públicos.
 */
class McpClient
{
    private const VERSION = '2025-06-18';

    /** @return list<array{name: string, description: string, schema: mixed}> */
    public static function tools(string $url, string $token): array
    {
        return Cache::remember('mcp-tools:'.sha1($url.'|'.$token), 600, function () use ($url, $token) {
            $res = self::rpc($url, $token, 'tools/list', []);

            return collect($res['tools'] ?? [])->filter(fn ($t) => is_array($t) && ! empty($t['name']))->take(30)
                ->map(fn ($t) => ['name' => (string) $t['name'], 'description' => mb_substr((string) ($t['description'] ?? ''), 0, 300), 'schema' => $t['inputSchema'] ?? null])
                ->values()->all();
        });
    }

    public static function call(string $url, string $token, string $tool, array $arguments): string
    {
        $res = self::rpc($url, $token, 'tools/call', ['name' => $tool, 'arguments' => (object) $arguments]);
        $text = collect($res['content'] ?? [])->map(fn ($c) => ($c['type'] ?? '') === 'text' ? (string) ($c['text'] ?? '') : json_encode($c, JSON_UNESCAPED_UNICODE))->implode("\n");
        if (! empty($res['isError'])) {
            throw new RuntimeException('A ferramenta respondeu com erro: '.mb_substr($text, 0, 300));
        }

        return mb_substr($text, 0, 4000);
    }

    /** Abre a sessão (initialize) e faz uma chamada JSON-RPC. */
    private static function rpc(string $url, string $token, string $method, array $params): array
    {
        if (! EventBus::allowedUrl($url)) {
            throw new RuntimeException('Endereço do servidor MCP não permitido.');
        }
        $headers = ['Accept' => 'application/json, text/event-stream', 'MCP-Protocol-Version' => self::VERSION] + ($token !== '' ? ['Authorization' => 'Bearer '.$token] : []);
        $http = fn (array $h) => Http::timeout(15)->withOptions(['allow_redirects' => false])->withHeaders($h);
        $init = $http($headers)->post($url, ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'initialize', 'params' => [
            'protocolVersion' => self::VERSION, 'capabilities' => (object) [], 'clientInfo' => ['name' => 'OmniFlow', 'version' => (string) config('app.version')],
        ]]);
        if (! $init->successful()) {
            throw new RuntimeException('O servidor MCP não respondeu ('.$init->status().').');
        }
        if ($session = $init->header('Mcp-Session-Id')) {
            $headers['Mcp-Session-Id'] = $session;
        }
        $http($headers)->post($url, ['jsonrpc' => '2.0', 'method' => 'notifications/initialized']);
        $res = $http($headers)->post($url, ['jsonrpc' => '2.0', 'id' => 2, 'method' => $method, 'params' => (object) $params]);
        if (! $res->successful()) {
            throw new RuntimeException('O servidor MCP não respondeu ('.$res->status().').');
        }
        $json = self::decode($res->body());
        if (isset($json['error'])) {
            throw new RuntimeException('Erro do servidor MCP: '.mb_substr((string) ($json['error']['message'] ?? ''), 0, 200));
        }

        return is_array($json['result'] ?? null) ? $json['result'] : [];
    }

    /** Resposta em JSON ou em SSE (linhas "data: {...}"): pega a mensagem com resultado. */
    public static function decode(string $body): array
    {
        $json = json_decode($body, true);
        if (is_array($json)) {
            return $json;
        }
        foreach (preg_split('/\r?\n/', $body) as $line) {
            if (str_starts_with($line, 'data:') && is_array($j = json_decode(trim(substr($line, 5)), true)) && (isset($j['result']) || isset($j['error']))) {
                return $j;
            }
        }

        return [];
    }
}
