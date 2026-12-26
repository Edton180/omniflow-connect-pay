<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstPsychosocial;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Questionário psicossocial anônimo pelo link ou QR Code (/psicossocial/{link}). */
class PsychosocialSurveyController extends Controller
{
    public function show(string $token): JsonResponse
    {
        try {
            return response()->json(SstPsychosocial::form($token));
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }

    public function answer(Request $request, string $token): JsonResponse
    {
        try {
            SstPsychosocial::answer($token, $request->only(['sector_id', 'answers', 'channel']));
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }

        return response()->json(['ok' => true]);
    }
}
