<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstEsocial;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

/** Painel de leitura do contador (/contador/esocial/{link}): eventos de SST da empresa e seus XML. */
class EsocialAccountantController extends Controller
{
    public function show(string $key): JsonResponse
    {
        try {
            return response()->json(SstEsocial::panel($key));
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }

    public function xml(string $key, string $id): Response|JsonResponse
    {
        try {
            $f = SstEsocial::panelXml($key, $id);
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }

        return response($f['xml'], 200, ['Content-Type' => 'application/xml; charset=UTF-8', 'Content-Disposition' => 'attachment; filename="'.$f['name'].'"']);
    }
}
