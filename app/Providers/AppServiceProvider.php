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
        // Tempo de sessão sem uso (Configurações do sistema › Autenticação)
        if (! $this->app->runningInConsole() && Installation::isComplete()) {
            $minutes = (int) \App\Support\Settings::get('session_timeout');
            if ($minutes > 0) {
                config(['session.lifetime' => $minutes]);
            }
        }

        // Durante uma atualização a fila só espera (os webhooks continuam sendo recebidos e guardados);
        // quando termina, volta a processar com o código novo.
        \Illuminate\Support\Facades\Queue::looping(fn () => ! \App\Services\System\UpdateService::updating());

        // E-mail de saída configurado pelo Super Admin (Configurações › E-mail) vale no lugar do .env
        if (Installation::isComplete()) {
            \App\Support\MailSettings::apply();
        }

        // E-mail de redefinição de senha: leva para a tela /reset-password da interface
        \Illuminate\Auth\Notifications\ResetPassword::toMailUsing(function ($user, string $token) {
            $url = rtrim((string) config('app.url'), '/').'/reset-password?token='.urlencode($token).'&email='.urlencode($user->email);
            $minutes = (int) config('auth.passwords.users.expire', 60);

            return (new \Illuminate\Notifications\Messages\MailMessage)
                ->subject('Redefinir sua senha - '.config('app.name'))
                ->greeting('Olá!')
                ->line('Recebemos um pedido para criar uma nova senha para a sua conta.')
                ->action('Criar nova senha', $url)
                ->line("O link vale por {$minutes} minutos.")
                ->line('Se não foi você, ignore este e-mail: sua senha continua a mesma.')
                ->salutation('Equipe '.config('app.name'));
        });

        // Webhooks: limite alto por origem (picos de mensagens são normais)
        RateLimiter::for('api-data', fn (Request $request) => Limit::perMinute((int) config('services.api_rate_limit', 900))->by($request->user()?->id ?: $request->ip()));
        RateLimiter::for('webhooks', fn (Request $request) => Limit::perMinute((int) config('services.webhook_rate_limit', 1200))->by($request->ip()));
        // Portais de SST: muitos funcionários entram da mesma rede da empresa; os envios contam por acesso
        RateLimiter::for('sst-portal', fn (Request $request) => Limit::perMinute(120)->by('sst-portal|'.$request->ip()));
        RateLimiter::for('sst-quote-decide', fn (Request $request) => Limit::perMinute(10)->by('sst-quote|'.$request->ip()));
        RateLimiter::for('sst-portal-write', fn (Request $request) => Limit::perMinute(20)->by('sst-portal-w|'.hash('sha256', (string) $request->header('X-Portal-Key')).'|'.$request->ip()));
        RateLimiter::for('api-v1', fn (Request $request) => Limit::perMinute(120)->by(hash('sha256', (string) $request->bearerToken()) ?: $request->ip()));
    }
}
