<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use App\Services\GoEngineBridge;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Só o motor em Go (que conhece a chave derivada do APP_KEY) chama as rotas /api/engine. */
class VerifyEngineSignature
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! config('omniflow.engine.enabled') || ! GoEngineBridge::verify($request)) {
            return response()->json(['error' => 'assinatura inválida'], 401);
        }

        return $next($request);
    }
}
