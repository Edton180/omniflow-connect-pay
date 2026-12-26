<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\DataException;
use App\Http\Controllers\Controller;
use App\Services\Sst\SstInspections;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Canal de denúncias anônimo (/denuncia/{link}). Não guarda IP, aparelho nem conta de quem denuncia:
 * só o relato, o protocolo e o resumo (hash) da senha de acompanhamento.
 */
class ReportChannelController extends Controller
{
    public function show(string $key): JsonResponse
    {
        return $this->run(fn () => array_diff_key(SstInspections::channel($key), ['_company' => 1]));
    }

    public function submit(Request $request, string $key): JsonResponse
    {
        $data = $request->validate([
            'category' => ['required', 'string', 'max:20'], 'description' => ['required', 'string', 'max:10000'],
            'place' => ['nullable', 'string', 'max:255'], 'occurred_on' => ['nullable', 'date_format:Y-m-d'],
        ]);

        return $this->run(fn () => SstInspections::submit($key, $data));
    }

    public function follow(Request $request): JsonResponse
    {
        $data = $request->validate(['protocol' => ['required', 'string', 'max:12'], 'secret' => ['required', 'string', 'max:20']]);

        return $this->run(fn () => SstInspections::follow($data['protocol'], $data['secret']));
    }

    private function run(\Closure $fn): JsonResponse
    {
        try {
            return response()->json($fn());
        } catch (DataException $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}
