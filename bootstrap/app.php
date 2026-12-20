<?php

use App\Http\Middleware\CheckInstallation;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

// Primeira execução sem .env (pacote do cPanel, computador): cria a partir do .env.example com uma
// APP_KEY nova, para o instalador do navegador abrir.
(static function (): void {
    $base = dirname(__DIR__);
    $env = $base.'/.env';
    if (getenv('OMNIFLOW_INSTALL_MODE') === false && ! is_file($env) && is_file($base.'/.env.example') && is_writable($base)) {
        $content = (string) file_get_contents($base.'/.env.example');
        $content = (string) preg_replace('/^APP_KEY=.*$/m', 'APP_KEY=base64:'.base64_encode(random_bytes(32)), $content);
        file_put_contents($env, $content);
    }
})();

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Atrás de proxy (Caddy, Nginx, Cloudflare): respeita https e o IP real. O padrão ("auto") só
        // aceita o cabeçalho com o IP do visitante vindo da própria máquina, da rede interna (Docker) ou
        // da Cloudflare: quem acessa direto não consegue forjar o IP para escapar das travas de login.
        $middleware->trustProxies(at: \App\Support\TrustedProxies::resolve(env('TRUSTED_PROXIES')));
        // Sem login: telas vão para /auth e a API responde 401
        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('api/*') ? null : '/auth');
        // A oferta WebRTC das chamadas precisa da quebra de linha final (sem ela a BOB não lê o SDP)
        $middleware->trimStrings(except: ['sdp']);
        $middleware->append(\App\Http\Middleware\SecurityHeaders::class);
        $middleware->web(append: [CheckInstallation::class, \App\Http\Middleware\EnsureAccountActive::class]);
        $middleware->api(append: [CheckInstallation::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
