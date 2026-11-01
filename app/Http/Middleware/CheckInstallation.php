<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use App\Support\Installation;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Antes da instalação toda página leva ao instalador; depois, o instalador fica fechado. */
class CheckInstallation
{
    public function handle(Request $request, Closure $next): Response
    {
        $installer = $request->is('install') || $request->is('install/*');
        $installed = Installation::isComplete();

        if (! $installed && ! $installer) {
            return $request->is('api/*') || $request->expectsJson()
                ? response()->json(['error' => 'Sistema ainda não instalado. Abra /install no navegador.'], 503)
                : redirect('/install');
        }
        if ($installed && $installer) {
            return redirect('/auth');
        }

        return $next($request);
    }
}
