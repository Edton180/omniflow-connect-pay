<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Http\Controllers\Controller;
use App\Services\Tef\TefException;
use App\Services\Tef\TefManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

/**
 * GET|POST /api/tef/retorno/{transaction}/{secret}
 *
 * Por onde o resultado da maquininha chega de fora: o aplicativo de pagamento do
 * smart POS depois do deeplink, o agente do caixa, ou o aviso do provedor de
 * nuvem. A rota é pública porque quem chama não tem login; o que a protege é o
 * segredo do endereço, calculado a partir do id da transação.
 *
 * O retorno nunca cria nem repete cobrança: ele só fecha uma transação que o
 * sistema já tinha aberto, e uma vez só.
 */
class TefCallbackController extends Controller
{
    public function __invoke(Request $request, TefManager $tef, string $transaction, string $secret): JsonResponse
    {
        $data = $request->isMethod('get') ? $request->query() : ($request->json()->all() ?: $request->all());
        try {
            $row = $tef->callback($transaction, $secret, is_array($data) ? $data : []);
        } catch (TefException $e) {
            return response()->json(['ok' => false, 'error' => $e->getMessage()], 422);
        } catch (Throwable $e) {
            report($e);

            return response()->json(['ok' => false, 'error' => 'Não foi possível registrar o retorno da maquininha.'], 500);
        }

        return response()->json(['ok' => true, 'status' => $row['status'], 'message' => $row['message'] ?? null]);
    }
}
