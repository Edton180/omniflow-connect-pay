<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Marketing\AdAccounts;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * ad-accounts {tenantId, action: list|save|remove|sync, ...}: contas de anúncio da empresa (Meta Ads
 * e Google Ads). Só administradores; os tokens são gravados criptografados e nunca são devolvidos.
 */
class AdAccountsFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenantId');
        if ($tenant === '' || ! $viewer->isAdminOf($tenant)) {
            $this->fail('Apenas administradores podem conectar contas de anúncio.', 403);
        }
        $svc = app(AdAccounts::class);
        try {
            switch ((string) $request->input('action', 'list')) {
                case 'save':
                    $svc->save($tenant, (array) $request->input('account', []));
                    break;
                case 'remove':
                    AdAccounts::remove($tenant, (string) $request->input('id'));
                    break;
                case 'sync':
                    $acc = DB::table('ad_accounts')->where('tenant_id', $tenant)->where('id', (string) $request->input('id'))->first();
                    if (! $acc) {
                        $this->fail('Conta não encontrada.', 404);
                    }
                    $svc->sync($acc);
                    break;
            }
        } catch (FunctionException $e) {
            throw $e;
        } catch (RuntimeException $e) {
            $this->fail($e->getMessage());
        }

        return ['success' => true, 'accounts' => AdAccounts::list($tenant)];
    }
}
