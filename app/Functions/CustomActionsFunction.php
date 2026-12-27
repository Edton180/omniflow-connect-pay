<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Integrations\Integrations;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * custom-actions {action: open, id, ticketId?}: endereço da ação personalizada com o token assinado.
 *                {action: secret|rotate, tenantId}: segredo para o sistema do cliente conferir a
 *                assinatura (só administrador; "rotate" troca e invalida o anterior).
 */
class CustomActionsFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $action = (string) $request->input('action', 'open');
        if ($action === 'secret' || $action === 'rotate') {
            $tenant = (string) $request->input('tenantId');
            if ($tenant === '' || ! $viewer->isAdminOf($tenant)) {
                $this->fail('Só o administrador vê o segredo das ações.', 403);
            }

            return ['success' => true, 'secret' => Integrations::secret($tenant, $action === 'rotate')];
        }
        $row = DB::table('custom_actions')->where('id', (string) $request->input('id'))->where('is_active', true)->first();
        if (! $row || ! $viewer->canAccessTenant($row->tenant_id)) {
            $this->fail('Ação não encontrada.', 404);
        }
        $roles = json_decode((string) $row->roles, true) ?: [];
        if ($roles && ! $viewer->isAdminOf($row->tenant_id) && ! array_filter($roles, fn ($r) => $viewer->hasRole((string) $r))) {
            $this->fail('Esta ação não está liberada para o seu perfil.', 403);
        }
        $user = DB::table('users')->where('id', $viewer->id)->first(['id', 'name', 'email']);

        return ['success' => true, 'url' => Integrations::actionUrl($row, $user, $request->input('ticketId') ?: null), 'open_mode' => $row->open_mode];
    }
}
