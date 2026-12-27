<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\DemoCompanies;
use App\Support\Audit;
use Illuminate\Http\Request;

/**
 * demo-companies (Super Admin): empresas de demonstração da instalação.
 *  {action: "get"}     → ligadas ou não, quais empresas e os logins
 *  {action: "enable"}  → cria a demonstração completa (de novo, do zero)
 *  {action: "disable"} → apaga as empresas de demonstração e tudo delas
 */
class DemoCompaniesFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $action = (string) $request->input('action', 'get');

        if ($action === 'enable') {
            @set_time_limit(300);
            DemoCompanies::install();
            Audit::log('settings.demo_companies_enabled', [], 'tenants', null, null, $viewer->id);
        } elseif ($action === 'disable') {
            @set_time_limit(300);
            $removed = DemoCompanies::remove();
            Audit::log('settings.demo_companies_disabled', ['companies' => $removed], 'tenants', null, null, $viewer->id);
        }

        return ['success' => true] + DemoCompanies::status();
    }
}
