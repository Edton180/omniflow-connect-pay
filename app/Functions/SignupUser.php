<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Http\Controllers\Api\AuthController;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Cadastro público (tela Criar conta). Mesmo fluxo de /api/auth/signup. */
class SignupUser extends ServerFunction
{
    protected bool $requiresAuth = false;

    public function handle(Request $request, Viewer $viewer): array|Response
    {
        return app(AuthController::class)->signup($request);
    }
}
