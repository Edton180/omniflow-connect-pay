<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** public-plans: planos ativos do sistema para a tela Criar conta (sem login). */
class PublicPlans extends ServerFunction
{
    protected bool $requiresAuth = false;

    public function handle(Request $request, Viewer $viewer): array
    {
        $plans = DB::table('plans')->whereNull('tenant_id')->where('is_active', true)->orderBy('price')
            ->get(['id', 'name', 'description', 'price', 'currency', 'billing_period', 'max_users', 'max_tickets']);

        return ['success' => true, 'plans' => $plans];
    }
}
