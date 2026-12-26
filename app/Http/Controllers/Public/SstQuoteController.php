<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstQuotes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Proposta de SST aberta pelo link (/proposta-sst/{link}), sem login: ver, aceitar ou recusar. */
class SstQuoteController extends Controller
{
    public function show(string $key): JsonResponse
    {
        return $this->run(fn () => SstQuotes::public($key));
    }

    public function accept(Request $request, string $key): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:120']]);

        return $this->run(fn () => SstQuotes::decide($key, true, $data['name'], null, $request->ip()));
    }

    public function reject(Request $request, string $key): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:120'], 'reason' => ['nullable', 'string', 'max:500']]);

        return $this->run(fn () => SstQuotes::decide($key, false, $data['name'], $data['reason'] ?? null, $request->ip()));
    }

    private function run(callable $fn): JsonResponse
    {
        try {
            return response()->json($fn(), 200, ['Cache-Control' => 'private, no-store']);
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}
