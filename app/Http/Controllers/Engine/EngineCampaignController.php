<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Engine;

use App\Http\Controllers\Controller;
use App\Services\Broadcast\BroadcastService;
use Illuminate\Http\JsonResponse;

/**
 * Rotas internas do motor em Go para os disparos em massa: o motor cuida do tempo entre envios
 * (várias campanhas ao mesmo tempo, pausa na hora) e o Laravel faz cada envio com as regras de sempre.
 */
class EngineCampaignController extends Controller
{
    public function __construct(private readonly BroadcastService $broadcasts) {}

    public function active(): JsonResponse
    {
        return response()->json(['campaigns' => $this->broadcasts->active()]);
    }

    public function step(string $id): JsonResponse
    {
        @set_time_limit(120);

        return response()->json($this->broadcasts->step($id));
    }
}
