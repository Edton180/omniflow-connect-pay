<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use App\Support\MailSettings;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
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

    /**
     * Certificado HTTPS em uso no domínio. $host troca só o endereço da conexão (ex.: o contêiner do
     * Caddy na rede interna, quando o servidor não alcança o próprio IP público); o nome conferido
     * no certificado continua sendo $domain.
     */
    public function ssl(string $domain, ?string $host = null): array
    {
        try {
            $ctx = stream_context_create(['ssl' => ['capture_peer_cert' => true, 'verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $domain]]);
            $client = @stream_socket_client('ssl://'.($host ?: $domain).':443', $errno, $errstr, 6, STREAM_CLIENT_CONNECT, $ctx);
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

    /** Dias antes do vencimento em que o painel e o e-mail passam a avisar (a renovação começa aos 30). */
    public const CERT_ALERT_DAYS = 14;

    /**
     * Com tão poucos dias (ou sem certificado válido), a conferência agendada pede sozinha a renovação ao
     * agente, como o botão "Renovar agora". Rede de proteção caso a renovação do servidor tenha parado.
     */
    public const RENEW_BEFORE_DAYS = 20;

    /** Quem emite e renova o certificado em cada modo de instalação. */
    public function renewalMethod(): array
    {
        return match ($this->mode()) {
            'docker' => [
                'by' => 'caddy',
                'label' => "Caddy (Let's Encrypt)",
                'detail' => 'O Caddy emite e renova sozinho cerca de 30 dias antes de vencer. O agente do servidor confere duas vezes por dia se ele está no ar e o religa se tiver parado.',
            ],
            'vps' => [
                'by' => 'certbot',
                'label' => "certbot (Let's Encrypt)",
                'detail' => 'O agente do servidor roda o certbot duas vezes por dia: ele renova a partir de 30 dias antes de vencer e recarrega o Nginx com o certificado novo.',
            ],
            default => [
                'by' => 'hospedagem',
                'label' => 'AutoSSL da hospedagem',
                'detail' => 'A hospedagem (cPanel) emite e renova o certificado. O sistema só confere a validade e avisa se estiver perto de vencer.',
            ],
        };
    }

    /** Domínio de verdade (não IP, não localhost), que pode receber certificado público. */
    public static function isPublicDomain(string $domain): bool
    {
        try {
            $domain = self::normalize($domain);
        } catch (InvalidArgumentException) {
            return false;
        }

        return $domain !== '' && ! filter_var($domain, FILTER_VALIDATE_IP) && $domain !== 'localhost';
    }

    /** Endereço interno do proxy HTTPS, para conferir o certificado quando o servidor não alcança o próprio IP público. */
    private function internalTlsHost(): ?string
    {
        return match ($this->mode()) {
            'docker' => 'caddy',
            'vps' => '127.0.0.1',
            default => null,
        };
    }

    public static function certState(array $ssl): string
    {
        if (! ($ssl['valid'] ?? false)) {
            return 'invalid';
        }
        $days = $ssl['days_left'] ?? null;

        return $days === null ? 'ok' : ($days < 0 ? 'expired' : ($days <= self::CERT_ALERT_DAYS ? 'expiring' : 'ok'));
    }

    /**
     * Confere os certificados dos domínios em uso, guarda para o painel e avisa por e-mail quando
     * algum está perto de vencer ou inválido. Com o sistema ainda em http num domínio que já aponta
     * para este servidor (o DNS não tinha propagado na instalação), pede ao agente para emitir.
     */
    public function checkCertificates(bool $notify = true): array
    {
        $appUrl = (string) config('app.url');
        $domains = [];
        $system = (string) (parse_url($appUrl, PHP_URL_HOST) ?: '');
        if (self::isPublicDomain($system)) {
            $domains['system'] = strtolower($system);
        }
        $evo = (string) config('evolution-go.public_domain');
        if (config('evolution-go.enabled') && self::isPublicDomain($evo)) {
            $domains['evolution'] = strtolower($evo);
        }

        $https = str_starts_with($appUrl, 'https://');
        $items = [];
        foreach ($domains as $role => $domain) {
            if ($role === 'system' && ! $https) {
                $items[] = ['role' => $role, 'domain' => $domain, 'state' => 'invalid', 'valid' => false, 'error' => 'O sistema ainda abre em http (sem certificado).'];

                continue;
            }
            $ssl = $this->ssl($domain);
            if (! $ssl['valid'] && ($internal = $this->internalTlsHost())) {
                $inside = $this->ssl($domain, $internal);
                $ssl = $inside['valid'] ? $inside : $ssl;
            }
            $items[] = ['role' => $role, 'domain' => $domain, 'state' => self::certState($ssl)] + $ssl;
        }

        $previous = $this->read('certificado.json');
        $data = [
            'checked_at' => now()->toIso8601String(),
            'https' => $https,
            'certificates' => $items,
            'alerted_at' => $previous['alerted_at'] ?? null,
            'issue_requested_at' => $previous['issue_requested_at'] ?? null,
            'auto_renew_requested_at' => $previous['auto_renew_requested_at'] ?? null,
        ];

        // Instalado com o domínio antes de o DNS propagar: emite assim que o domínio apontar para cá
        if (! $https && isset($domains['system']) && $this->usesAgent() && $this->dns($domains['system'])['points_here']) {
            $state = $this->read('status.json')['state'] ?? null;
            if (! in_array($state, ['pending', 'applying'], true)) {
                try {
                    $this->request($domains['system'], (string) config('evolution-go.public_domain'), (string) config('app.acme_email'), null);
                    $data['issue_requested_at'] = now()->toIso8601String();
                } catch (InvalidArgumentException $e) {
                    Log::warning('Certificado HTTPS: emissão automática não pedida', ['erro' => $e->getMessage()]);
                }
            }
        }

        // Perto de vencer (ou inválido com o sistema em https): pede a renovação ao agente, no máximo a cada 12 horas
        $due = array_filter($items, fn ($c) => ! ($c['role'] === 'system' && ! $https)
            && (! ($c['valid'] ?? false) || ($c['days_left'] ?? PHP_INT_MAX) <= self::RENEW_BEFORE_DAYS));
        $lastAuto = $data['auto_renew_requested_at'] ? Carbon::parse($data['auto_renew_requested_at']) : null;
        $running = in_array($this->read('renovacao.json')['state'] ?? null, ['pending', 'running'], true);
        if ($notify && $due && $this->usesAgent() && ! $running && (! $lastAuto || $lastAuto->lt(now()->subHours(12)))) {
            $this->requestRenewal(null, 'auto');
            $data['auto_renew_requested_at'] = now()->toIso8601String();
        }

        $problems = array_filter($items, fn ($c) => $c['state'] !== 'ok' && ! ($c['role'] === 'system' && ! $https));
        $last = $data['alerted_at'] ? Carbon::parse($data['alerted_at']) : null;
        if ($notify && $problems && (! $last || $last->lt(now()->subDays(3)))) {
            if ($this->notifyCertificates($problems)) {
                $data['alerted_at'] = now()->toIso8601String();
            }
        }
        if ($problems) {
            Log::warning('Certificado HTTPS precisa de atenção', ['certificados' => array_values($problems)]);
        }

        $this->write('certificado.json', $data);

        return $data;
    }

    /** Última conferência dos certificados e da renovação, para o painel. */
    public function certificates(): array
    {
        return $this->read('certificado.json') + [
            'method' => $this->renewalMethod(),
            'renewal' => $this->read('renovacao.json'),
            'alert_days' => self::CERT_ALERT_DAYS,
        ];
    }

    /** E-mail aos super administradores (só com o e-mail do sistema configurado). */
    private function notifyCertificates(array $problems): bool
    {
        if (! MailSettings::configured()) {
            return false;
        }
        $emails = DB::table('user_roles')->join('users', 'users.id', '=', 'user_roles.user_id')
            ->where('user_roles.role', 'super_admin')->pluck('users.email')
            ->filter(fn ($e) => filter_var($e, FILTER_VALIDATE_EMAIL))->unique()->values()->all();
        if ($emails === []) {
            return false;
        }
        $lines = array_map(fn ($c) => match ($c['state']) {
            'expiring' => "- {$c['domain']}: vence em {$c['days_left']} dia(s).",
            'expired' => "- {$c['domain']}: vencido.",
            default => "- {$c['domain']}: sem certificado válido (".($c['error'] ?? 'erro na conexão').').',
        }, $problems);
        $link = rtrim((string) config('app.url'), '/').'/admin/dominios';
        $body = "O certificado HTTPS do sistema precisa de atenção:\n\n".implode("\n", $lines)
            ."\n\nA renovação é automática ({$this->renewalMethod()['label']}). Se o aviso continuar, abra Domínios e SSL e clique em Renovar agora: {$link}";
        try {
            MailSettings::apply();
            Mail::raw($body, fn ($m) => $m->to($emails)->subject('Certificado HTTPS - atenção'));

            return true;
        } catch (Throwable $e) {
            report($e);

            return false;
        }
    }

    /** Pedido do painel para o agente rodar a renovação agora. */
    public function requestRenewal(?string $userId, string $source = 'panel'): array
    {
        if (! $this->usesAgent()) {
            throw new InvalidArgumentException('Na hospedagem o certificado é renovado pelo AutoSSL do painel da hospedagem.');
        }
        $this->write('renovar.json', ['id' => (string) Str::uuid(), 'source' => $source, 'requested_by' => $userId, 'requested_at' => now()->toIso8601String()]);
        $this->write('renovacao.json', ['state' => 'pending', 'source' => $source, 'message' => $source === 'auto'
            ? 'O certificado está perto de vencer: renovação pedida sozinha ao servidor (até 1 minuto).'
            : 'Aguardando o servidor (até 1 minuto).', 'updated_at' => now()->toIso8601String()] + $this->lastRenewed());

        return ['message' => 'Pedido enviado. O servidor confere e renova o certificado em até 1 minuto.'];
    }

    /** Usado pelo agente: devolve o pedido de renovação do painel (uma vez só). */
    public function takeRenewal(): ?array
    {
        $req = $this->read('renovar.json');
        if (! $req) {
            return null;
        }
        @unlink($this->dir().'/renovar.json');
        $this->write('renovacao.json', ['state' => 'running', 'source' => $req['source'] ?? 'panel', 'message' => 'Conferindo e renovando o certificado...', 'updated_at' => now()->toIso8601String()] + $this->lastRenewed());

        return $req;
    }

    /**
     * Resultado da renovação. $renewed = o certificado foi trocado de fato (o hook de deploy do certbot
     * chama com --renovado), o que vale também para as renovações do certbot.timer fora do agente.
     */
    public function reportRenewal(string $state, string $message, bool $renewed = false): void
    {
        $current = $this->read('renovacao.json');
        $last = $renewed ? ['last_renewed_at' => now()->toIso8601String()] : $this->lastRenewed($current);
        if ($renewed && in_array($current['state'] ?? null, ['pending', 'running'], true)) {
            // O agente está no meio de um pedido: ele mesmo grava o resultado; aqui só a data da troca
            $this->write('renovacao.json', $last + $current);

            return;
        }
        $this->write('renovacao.json', ['state' => $state, 'source' => $current['source'] ?? null, 'message' => mb_substr($message, 0, 2000), 'updated_at' => now()->toIso8601String()] + $last);
    }

    private function lastRenewed(?array $status = null): array
    {
        $at = ($status ?? $this->read('renovacao.json'))['last_renewed_at'] ?? null;

        return $at ? ['last_renewed_at' => $at] : [];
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
            'id' => (string) Str::uuid(),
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
