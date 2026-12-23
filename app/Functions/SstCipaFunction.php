<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\Viewer;
use App\Services\Sst\SstCipa;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * sst-cipa {action: "link", voter_id}: novo link de votação para um eleitor que ainda não votou.
 * Só administradores e gerentes da empresa.
 */
class SstCipaFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        if ($request->input('action') !== 'link') {
            $this->fail('Ação inválida.', 422);
        }
        $tenantId = DB::table('sst_cipa_voters')->where('id', (string) $request->input('voter_id'))->value('tenant_id');
        if (! $tenantId || ! ($viewer->isSuperAdmin || Access::manages($viewer, $tenantId))) {
            $this->fail('Não encontrado.', 404);
        }

        return ['url' => SstCipa::newLink((string) $request->input('voter_id'))];
    }
}
