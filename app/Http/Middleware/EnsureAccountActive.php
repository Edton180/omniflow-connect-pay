<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Conta desativada perde o acesso na hora, em qualquer rota: a sessão que estava aberta é encerrada
 * na próxima chamada (antes só caía quando a tela conferia a sessão).
 */
class EnsureAccountActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        // As rotas de login tratam a conta desativada por conta própria
        if ($user && $user->is_active === false && ! $request->is('api/auth/*')) {
            Auth::guard('web')->logout();
            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['error' => ['message' => 'Esta conta está desativada. Fale com o administrador.', 'code' => 'user_banned']], 401);
            }

            return redirect('/auth');
        }

        return $next($request);
    }
}
