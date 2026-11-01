<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Providers;

use App\Support\Installation;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Antes da instalação ainda não há tabelas: sessão e cache do instalador ficam em arquivo.
        if (! $this->app->runningInConsole() && ! Installation::isComplete()) {
            config(['session.driver' => 'file', 'cache.default' => 'file']);
        }
    }

    public function boot(): void
    {
        // Durante uma atualização a fila só espera (os webhooks continuam sendo recebidos e guardados);
        // quando termina, volta a processar com o código novo.
        \Illuminate\Support\Facades\Queue::looping(fn () => ! \App\Services\System\UpdateService::updating());

        // Webhooks: limite alto por origem (picos de mensagens são normais)
        RateLimiter::for('api-data', fn (Request $request) => Limit::perMinute(900)->by($request->user()?->id ?: $request->ip()));
        RateLimiter::for('webhooks', fn (Request $request) => Limit::perMinute((int) config('services.webhook_rate_limit', 1200))->by($request->ip()));
        RateLimiter::for('api-v1', fn (Request $request) => Limit::perMinute(120)->by(hash('sha256', (string) $request->bearerToken()) ?: $request->ip()));
    }
}
