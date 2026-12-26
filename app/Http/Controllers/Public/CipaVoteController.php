<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstCipa;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Eleição da CIPA pelo link pessoal (/cipa/votar/{link}): mostra os candidatos e registra o voto secreto. */
class CipaVoteController extends Controller
{
    public function show(string $token): JsonResponse
    {
        return response()->json(SstCipa::ballotFor($token));
    }

    public function vote(Request $request, string $token): JsonResponse
    {
        $data = $request->validate(['candidate_id' => ['nullable', 'uuid']]);
        try {
            SstCipa::vote($token, $data['candidate_id'] ?? null);
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }

        return response()->json(['ok' => true]);
    }
}
