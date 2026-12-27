<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use App\Http\Controllers\Api\DataController;
use App\Http\Controllers\Api\TwoFactorController;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Configurações do sistema › "Obrigar verificação em duas etapas para administradores": o administrador
 * que ainda não ligou a verificação só consegue ligá-la (rotas /api/auth/2fa) e abrir a tela que pede isso.
 */
class RequireTwoFactor
{
    /** Funções que a tela de login e a tela de ativação usam. */
    private const OPEN_FUNCTIONS = ['app-settings', 'system-settings', 'check-super-admin', 'public-plans'];

    /** Tabelas que a interface lê para montar a sessão (somente leitura). */
    private const READ_TABLES = ['user_roles', 'profiles', 'tenants', 'system_settings', 'landing_page_settings'];

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        // Super admin usando "Entrar como": ele já passou pela própria verificação
        if (! $user || $request->session()->has(\App\Http\Controllers\Api\ImpersonationController::KEY) || ! TwoFactorController::setupRequired($user)) {
            return $next($request);
        }
        $fn = $request->route('name');
        if (is_string($fn) && $request->is('api/functions/*') && in_array($fn, self::OPEN_FUNCTIONS, true)) {
            return $next($request);
        }
        if ($request->is('api/data') && ($request->input('op') ?? 'select') === 'select'
            && in_array($request->input('table'), self::READ_TABLES, true)) {
            return $next($request);
        }

        return DataController::error('Ligue a verificação em duas etapas para continuar. Ela é obrigatória para administradores.', 403, 'two_factor_setup_required');
    }
}
