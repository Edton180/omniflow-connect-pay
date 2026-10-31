<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\DataException;
use App\Data\RestQuery;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * API de dados usada pelas telas: POST /api/data com
 * {table, op, select, filters, order, limit, offset, single, count, head, values,
 *  onConflict, ignoreDuplicates, returning}. Tudo passa pelas regras de acesso
 * (app/Data/policies.php) e pelos gatilhos (app/Data/Hooks.php).
 */
class DataController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        try {
            $result = RestQuery::as(Viewer::current())->run($request->json()->all());

            return response()->json($result);
        } catch (DataException $e) {
            return self::error($e->getMessage(), $e->status, $e->codeName);
        } catch (\Illuminate\Database\QueryException $e) {
            Log::warning('Consulta recusada pelo banco', ['table' => $request->input('table'), 'error' => $e->getMessage()]);
            $code = (string) ($e->errorInfo[1] ?? '');
            $message = match ($code) {
                '1062' => 'Já existe um registro com esses dados.',
                '1451' => 'Este registro está em uso e não pode ser excluído.',
                '1452' => 'Registro relacionado não encontrado.',
                '1048' => 'Preencha os campos obrigatórios.',
                default => 'Não foi possível salvar os dados.',
            };

            return self::error($message, 409, $code === '1062' ? '23505' : ($code === '1451' || $code === '1452' ? '23503' : 'DB'.$code));
        } catch (Throwable $e) {
            report($e);

            return self::error('Erro inesperado no servidor.', 500);
        }
    }

    public static function error(string $message, int $status = 400, ?string $code = null): JsonResponse
    {
        return response()->json(['error' => ['message' => $message, 'code' => $code]], $status);
    }
}
