<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * Login com a marca da empresa (/entrar/{empresa}): devolve só o nome e a logo, e só quando a
 * empresa ativa colocou a própria logo. Sem logo, a tela de login segue com a marca do sistema.
 */
class CompanyLoginController extends Controller
{
    public function show(string $tenant): JsonResponse
    {
        $t = DB::table('tenants')->where('slug', $tenant)->where('is_active', true)->whereNotNull('logo_url')->where('logo_url', '!=', '')
            ->first(['name', 'logo_url']);
        abort_unless($t, 404, 'Empresa não encontrada.');

        return response()->json(['name' => $t->name, 'logo_url' => $t->logo_url]);
    }
}
