<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Informações do servidor (Super admin › Dashboard). */
class ServerInfo extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $this->requireSuperAdmin($viewer);
        $health = app(SystemHealth::class)->handle($request, $viewer);

        // IP público do servidor (para liberar em firewalls de gateways e APIs)
        $ip = Cache::remember('omniflow.public_ip', now()->addHours(6), function () {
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

        $appUrl = rtrim((string) config('app.url'), '/');

        return $health + [
            'public_ip' => $ip,
            'domain' => parse_url($appUrl, PHP_URL_HOST) ?: $request->getHost(),
            'ssl' => str_starts_with($appUrl, 'https://') || $request->isSecure(),
            'environment' => app()->environment(),
            'version' => (string) config('app.version'),
            'php_version' => PHP_MAJOR_VERSION.'.'.PHP_MINOR_VERSION,
            'laravel_version' => app()->version(),
            'install_mode' => (string) config('app.install_mode'),
            'app_url' => $appUrl,
            'webhook_base_url' => $appUrl.'/api/webhooks',
            'queue_driver' => config('queue.default'),
        ];
    }
}
