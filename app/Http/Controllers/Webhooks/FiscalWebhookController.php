<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Http\Controllers\Controller;
use App\Services\Pdv\FiscalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Throwable;

/**
 * GET|POST /api/webhooks/fiscal/{tenant}/{secret}
 *
 * Aviso do provedor da nota fiscal (por exemplo a Webmania) de que uma nota mudou
 * de situação: autorizada, rejeitada, cancelada ou saindo da contingência.
 *
 * Como em todos os webhooks do sistema, o aviso só diz QUAL nota mudou: a
 * situação é consultada de novo na API do provedor antes de ser gravada. É isso
 * que torna seguro um aviso sem assinatura.
 */
class FiscalWebhookController extends Controller
{
    public function __invoke(Request $request, FiscalService $fiscal, string $tenant, string $secret): JsonResponse
    {
        $data = $request->isMethod('get') ? $request->query() : ($request->json()->all() ?: $request->all());
        try {
            $result = $fiscal->webhook($tenant, $secret, is_array($data) ? $data : []);
        } catch (InvalidArgumentException $e) {
            return response()->json(['ok' => false, 'error' => $e->getMessage()], 422);
        } catch (Throwable $e) {
            report($e);

            return response()->json(['ok' => false, 'error' => 'Não foi possível processar o aviso da nota.'], 500);
        }

        return response()->json($result, 200);
    }
}
