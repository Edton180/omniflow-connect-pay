<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Services\Status\StatusPage;
use Illuminate\Http\JsonResponse;

/** GET /api/status: situação pública dos módulos (sem login). */
class StatusController extends Controller
{
    public function __invoke(): JsonResponse
    {
        return response()->json(StatusPage::build())->header('Cache-Control', 'public, max-age=60');
    }
}
