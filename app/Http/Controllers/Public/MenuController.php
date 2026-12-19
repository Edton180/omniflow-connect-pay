<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Services\Pdv\MenuService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * Cardápio digital público (/cardapio/{código}?loja=...&mesa=...): o cliente vê os produtos e manda o
 * pedido da mesa, que espera o garçom confirmar. Só funciona com o cardápio ligado no PDV.
 */
class MenuController extends Controller
{
    public function __construct(private readonly MenuService $menu) {}

    public function show(Request $request, string $token): JsonResponse
    {
        return $this->safe(fn () => $this->menu->publicMenu($token, $this->storeId($request)));
    }

    public function order(Request $request, string $token): JsonResponse
    {
        return $this->safe(fn () => $this->menu->publicOrder($token, $this->storeId($request), (string) $request->input('table', ''),
            $request->input('name'), (array) $request->input('items', []), $request->input('notes')));
    }

    public function status(string $token, string $id): JsonResponse
    {
        return $this->safe(fn () => $this->menu->publicStatus($token, $id));
    }

    private function storeId(Request $request): ?string
    {
        $id = (string) ($request->input('store') ?? '');

        return preg_match('/^[0-9a-f-]{36}$/i', $id) ? $id : null;
    }

    private function safe(callable $fn): JsonResponse
    {
        try {
            return response()->json($fn());
        } catch (InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    }
}
