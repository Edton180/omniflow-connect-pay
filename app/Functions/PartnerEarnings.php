<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Payments\PartnerWallet;
use Illuminate\Http\Request;

/** partner-earnings: quanto a plataforma (super admin) ganhou com cada empresa parceira, no mês e no total. */
class PartnerEarnings extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requirePlatform($viewer, 'revenda');

        return ['success' => true, 'earnings' => PartnerWallet::earnings()];
    }
}
