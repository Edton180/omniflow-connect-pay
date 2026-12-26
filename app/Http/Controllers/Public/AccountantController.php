<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\Fiscal\AccountantService;
use Illuminate\Http\JsonResponse;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Espaço do contador (/contador/{código}): sem login, só leitura. Mostra os meses e baixa o pacote
 * do mês com os XMLs e as planilhas. O código é o do link que a empresa criou.
 */
class AccountantController extends Controller
{
    public function __construct(private readonly AccountantService $accountant) {}

    public function show(string $token): JsonResponse
    {
        try {
            return response()->json($this->accountant->publicSummary($token));
        } catch (InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 404);
        }
    }

    public function download(string $token, string $month): Response
    {
        try {
            $file = $this->accountant->publicPackage($token, $month);
        } catch (InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 404);
        }

        return response()->download($file, 'contador-'.$month.'.zip', ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    /** O administrador baixa o mesmo pacote de dentro do sistema (Relatórios Fiscais › Contador). */
    public function adminDownload(string $tenant, string $month): Response
    {
        abort_unless(Viewer::current()->isAdminOf($tenant), 403, 'Só o administrador da empresa baixa o pacote do contador.');
        try {
            $file = $this->accountant->package($tenant, $month);
        } catch (InvalidArgumentException $e) {
            abort(422, $e->getMessage());
        }

        return response()->download($file, 'contador-'.$month.'.zip', ['Content-Type' => 'application/zip', 'Cache-Control' => 'no-store'])->deleteFileAfterSend();
    }
}
