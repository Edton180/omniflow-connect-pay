<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\GoEngineBridge;
use Illuminate\Http\JsonResponse;

/**
 * Diz ao navegador como receber as atualizações: pelo WebSocket do motor em Go (com um
 * token curto) ou, quando o motor não está rodando (ex.: hospedagem cPanel), por consulta periódica.
 */
class RealtimeTokenController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);

        return response()->json(GoEngineBridge::realtimeInfo($viewer))->header('Cache-Control', 'no-store');
    }
}
