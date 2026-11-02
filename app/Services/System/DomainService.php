<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Throwable;

/**
 * Domínios do sistema e da Evolution Go.
 *
 * O painel grava o pedido em storage/app/dominios/pedido.json. Em Docker e VPS
 * o agente do servidor (scripts/dominios.sh, cron do root a cada minuto)
 * aplica: Caddy ou Nginx + Let's Encrypt, APP_URL e webhooks, e devolve o
 * resultado em status.json. Em hospedagem (cPanel) o próprio painel grava o
 * APP_URL no .env e o SSL fica com o AutoSSL da hospedagem.
 */
class DomainService
{
    private function dir(): string
    {
        $dir = storage_path('app/dominios');
        if (! is_dir($dir)) {
            @mkdir($dir, 0770, true);
        }

        return $dir;
    }

    public function mode(): string
    {
        return (string) config('app.install_mode');
    }

    public function usesAgent(): bool
    {
        return in_array($this->mode(), ['docker', 'vps'], true);
    }

    public static function normalize(?string $domain): string
    {
        $d = strtolower(trim((string) $domain));
        $d = preg_replace('#^https?://#', '', $d);
        $d = rtrim(explode('/', $d)[0], '.');
        if ($d === '') {
            return '';
        }
        if (! preg_match('/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/', $d)) {
            throw new InvalidArgumentException("Domínio inválido: {$domain}. Use algo como atendimento.suaempresa.com.br");
        }

        return $d;
    }

    public function read(string $file): array
    {
        $path = $this->dir().'/'.$file;

        return is_file($path) ? (json_decode((string) file_get_contents($path), true) ?: []) : [];
    }

    private function write(string $file, array $data): void
    {
        file_put_contents($this->dir().'/'.$file, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX);
    }

    public function current(): array
    {
        $appUrl = rtrim((string) config('app.url'), '/');
        $evo = (string) config('evolution-go.public_domain');

        return [
            'system_domain' => parse_url($appUrl, PHP_URL_HOST) ?: '',
            'system_url' => $appUrl,
            'evolution_domain' => $evo,
            'evolution_enabled' => (bool) config('evolution-go.enabled'),
            'evolution_url' => $this->evolutionUrl(),
            'evolution_suggested' => self::suggestEvolution(parse_url($appUrl, PHP_URL_HOST) ?: ''),
            'acme_email' => (string) config('app.acme_email'),
        ];
    }

    /** Onde abrir a Evolution Go no navegador agora (domínio com HTTPS, ou o endereço gravado na instalação). */
    public function evolutionUrl(): ?string
    {
        if (! config('evolution-go.enabled')) {
            return null;
        }
        $domain = (string) config('evolution-go.public_domain');
        if ($domain !== '') {
            return 'https://'.$domain;
        }
        $url = (string) config('evolution-go.public_url');
        if ($url !== '') {
            return $url;
        }
        // Instalações antigas: mesmo host do sistema, na porta da Evolution Go
        $host = parse_url((string) config('app.url'), PHP_URL_HOST) ?: 'localhost';
        $port = parse_url((string) config('evolution-go.url'), PHP_URL_PORT) ?: 4000;

        return 'http://'.$host.':'.$port;
    }

    /**
     * Subdomínio sugerido para a Evolution Go a partir do domínio do sistema (mesma regra do instalador):
     * atendimento.empresa.com.br → evolution.empresa.com.br; empresa.com.br → evolution.empresa.com.br.
     */
    public static function suggestEvolution(string $system): string
    {
        try {
            $system = self::normalize($system);
        } catch (InvalidArgumentException) {
            return '';
        }
        if ($system === '' || filter_var($system, FILTER_VALIDATE_IP) || ! str_contains($system, '.') || $system === 'localhost') {
            return '';
        }
        $rest = substr($system, strpos($system, '.') + 1);
        if (! str_contains($rest, '.') || preg_match('/^(com|net|org|gov|edu|app|art|blog|eco|ind|inf|med|adv|eng|tec|srv)\.[a-z]{2}$/', $rest)) {
            return 'evolution.'.$system;
        }

        return 'evolution.'.$rest;
    }

    public function publicIp(): ?string
    {
        return Cache::remember('omniflow.public_ip', now()->addHours(6), function () {
            foreach (['https://api.ipify.org', 'https://ifconfig.me/ip', 'https://icanhazip.com'] as $url) {
                try {
                    $res = Http::timeout(4)->get($url);
                    $ip = trim($res->body());
                    if ($res->successful() && filter_var($ip, FILTER_VALIDATE_IP)) {
                        return $ip;
                    }
                } catch (Throwable) {
                }
            }

            return null;
        });
    }

    /** Para onde o domínio aponta (A/AAAA/CNAME) e se é este servidor. */
    public function dns(string $domain): array
    {
        $ips = [];
        $cname = null;
        try {
            foreach (@dns_get_record($domain, DNS_A + DNS_AAAA + DNS_CNAME) ?: [] as $r) {
                if (isset($r['ip'])) {
                    $ips[] = $r['ip'];
                } elseif (isset($r['ipv6'])) {
                    $ips[] = $r['ipv6'];
                } elseif (isset($r['target'])) {
                    $cname = $r['target'];
                }
            }
        } catch (Throwable) {
        }
        if (! $ips && ($resolved = gethostbynamel($domain))) {
            $ips = $resolved;
        }
        $server = $this->publicIp();

        return [
            'domain' => $domain,
            'records' => array_values(array_unique($ips)),
            'cname' => $cname,
            'server_ip' => $server,
            'points_here' => $server !== null && in_array($server, $ips, true),
            'resolves' => (bool) $ips,
        ];
    }

    /** Certificado HTTPS em uso no domínio. */
    public function ssl(string $domain): array
    {
        try {
            $ctx = stream_context_create(['ssl' => ['capture_peer_cert' => true, 'verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $domain]]);
            $client = @stream_socket_client("ssl://{$domain}:443", $errno, $errstr, 6, STREAM_CLIENT_CONNECT, $ctx);
            if (! $client) {
                return ['valid' => false, 'error' => $errstr ?: 'sem HTTPS'];
            }
            $cert = openssl_x509_parse(stream_context_get_params($client)['options']['ssl']['peer_certificate']);
            fclose($client);

            return [
                'valid' => true,
                'issuer' => $cert['issuer']['O'] ?? $cert['issuer']['CN'] ?? null,
                'expires_at' => isset($cert['validTo_time_t']) ? date(DATE_ATOM, $cert['validTo_time_t']) : null,
                'days_left' => isset($cert['validTo_time_t']) ? (int) floor(($cert['validTo_time_t'] - time()) / 86400) : null,
            ];
        } catch (Throwable $e) {
            return ['valid' => false, 'error' => $e->getMessage()];
        }
    }

    /**
     * Registra o pedido de troca (ou aplica direto na hospedagem).
     *
     * @return array{applied:bool, message:string}
     */
    public function request(string $system, string $evolution, string $email, ?string $userId): array
    {
        $system = self::normalize($system);
        $evolution = self::normalize($evolution);
        if ($system === '') {
            throw new InvalidArgumentException('Informe o domínio do sistema.');
        }
        // Evolution Go ligada e sem domínio informado: usa o subdomínio sugerido. Se o DNS dele ainda
        // não existir, o agente aplica só o do sistema e avisa (não trava a troca do domínio principal).
        $auto = false;
        if ($evolution === '' && config('evolution-go.enabled') && $this->usesAgent()) {
            $evolution = self::suggestEvolution($system);
            $auto = $evolution !== '';
        }
        if ($evolution !== '' && $evolution === $system) {
            throw new InvalidArgumentException('Use um subdomínio diferente para a Evolution Go (ex.: evo.suaempresa.com.br).');
        }
        if ($email !== '' && ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new InvalidArgumentException('E-mail inválido para o certificado.');
        }

        if (! $this->usesAgent()) {
            $this->setEnv(['APP_URL' => 'https://'.$system, 'SESSION_SECURE_COOKIE' => 'true']);
            $this->write('status.json', ['state' => 'applied', 'message' => 'Endereço atualizado. Ative o SSL (AutoSSL/Let\'s Encrypt) no painel da hospedagem.', 'system_domain' => $system, 'updated_at' => now()->toIso8601String()]);

            return ['applied' => true, 'message' => 'Endereço do sistema atualizado para https://'.$system.'. Entre de novo pelo novo endereço.'];
        }

        $this->write('pedido.json', [
            'id' => (string) \Illuminate\Support\Str::uuid(),
            'system_domain' => $system,
            'evolution_domain' => $evolution,
            'evolution_auto' => $auto,
            'acme_email' => $email,
            'requested_by' => $userId,
            'requested_at' => now()->toIso8601String(),
        ]);
        $this->write('status.json', ['state' => 'pending', 'message' => 'Aguardando o servidor aplicar (até 1 minuto).', 'updated_at' => now()->toIso8601String()]);

        return ['applied' => false, 'message' => 'Pedido registrado. O servidor aplica em até 1 minuto e emite o certificado HTTPS.'];
    }

    /** Usado pelo agente: devolve o pedido pendente e marca como em andamento. */
    public function takePending(): ?array
    {
        $req = $this->read('pedido.json');
        $status = $this->read('status.json');
        if (! $req || ($status['request_id'] ?? null) === $req['id'] && in_array($status['state'] ?? '', ['applying', 'applied', 'error'], true)) {
            return null;
        }
        $this->write('status.json', ['state' => 'applying', 'request_id' => $req['id'], 'message' => 'Aplicando domínios e emitindo certificados...', 'updated_at' => now()->toIso8601String()]);

        return $req;
    }

    public function report(string $state, string $message): void
    {
        $req = $this->read('pedido.json');
        $this->write('status.json', ['state' => $state, 'request_id' => $req['id'] ?? null, 'message' => mb_substr($message, 0, 2000), 'updated_at' => now()->toIso8601String()]);
    }

    /** Grava chaves no .env (hospedagem) e recarrega a configuração. */
    private function setEnv(array $values): void
    {
        $path = app()->environmentFilePath();
        if (! is_writable($path)) {
            throw new InvalidArgumentException('Sem permissão para gravar o arquivo .env. Ajuste a permissão ou altere APP_URL manualmente.');
        }
        $env = (string) file_get_contents($path);
        foreach ($values as $key => $value) {
            $line = $key.'='.(preg_match('/\s/', $value) ? '"'.$value.'"' : $value);
            $env = preg_match("/^{$key}=.*$/m", $env) ? preg_replace("/^{$key}=.*$/m", $line, $env) : rtrim($env)."\n".$line."\n";
        }
        file_put_contents($path, $env, LOCK_EX);
        if (app()->configurationIsCached()) {
            Artisan::call('config:cache');
        }
    }
}
