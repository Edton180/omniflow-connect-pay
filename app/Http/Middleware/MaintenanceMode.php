<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use App\Http\Controllers\Api\DataController;
use App\Support\Settings;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Modo de manutenção (Configurações do sistema): as telas das empresas param e só o Super Admin
 * continua usando. Webhooks, login do Super Admin e configurações públicas seguem funcionando.
 */
class MaintenanceMode
{
    /** Funções que a tela de login e o instalador usam antes de entrar. */
    private const OPEN_FUNCTIONS = ['app-settings', 'signup-user', 'check-super-admin', 'system-settings', 'public-plans'];

    public function handle(Request $request, Closure $next): Response
    {
        if (! Settings::get('maintenance_mode')) {
            return $next($request);
        }
        if ($request->route('name') && in_array($request->route('name'), self::OPEN_FUNCTIONS, true)) {
            return $next($request);
        }
        $id = $request->user()?->getAuthIdentifier();
        if ($id && DB::table('user_roles')->where('user_id', $id)->where('role', 'super_admin')->exists()) {
            return $next($request);
        }

        return DataController::error((string) Settings::get('maintenance_message'), 503, 'maintenance');
    }
}
