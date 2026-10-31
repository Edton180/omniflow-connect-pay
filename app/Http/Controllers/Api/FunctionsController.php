<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\DataException;
use App\Data\Viewer;
use App\Functions;
use App\Functions\FunctionException;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Ações do servidor chamadas pelas telas: POST /api/functions/{nome}.
 */
class FunctionsController extends Controller
{
    /** @var array<string, class-string<Functions\ServerFunction>> */
    public const MAP = [
        'signup-user' => Functions\SignupUser::class,
        'create-user' => Functions\CreateUser::class,
        'create-tenant' => Functions\CreateTenant::class,
        'list-support-admins' => Functions\ListSupportAdmins::class,
        'get-system-secrets' => Functions\GetSystemSecrets::class,
        'save-system-secrets' => Functions\SaveSystemSecrets::class,
        'system-health' => Functions\SystemHealth::class,
        'server-info' => Functions\ServerInfo::class,
    ];

    public function __invoke(Request $request, string $name): Response
    {
        $class = self::MAP[$name] ?? null;
        if (! $class) {
            return response()->json(['success' => false, 'error' => "Ação desconhecida: {$name}"], 404);
        }
        $function = app($class);
        $viewer = Viewer::current();
        if ($function->requiresAuth() && $viewer->isGuest()) {
            return response()->json(['success' => false, 'error' => 'Entre no sistema para continuar.'], 401);
        }

        try {
            $result = $function->handle($request, $viewer);

            return $result instanceof Response ? $result : response()->json($result);
        } catch (FunctionException $e) {
            return response()->json(array_merge(['success' => false, 'error' => $e->getMessage()], $e->extra), $e->status);
        } catch (ValidationException $e) {
            return response()->json(['success' => false, 'error' => collect($e->errors())->flatten()->first(), 'errors' => $e->errors()], 200);
        } catch (DataException $e) {
            return response()->json(['success' => false, 'error' => $e->getMessage()], $e->status);
        } catch (Throwable $e) {
            report($e);

            return response()->json(['success' => false, 'error' => 'Erro inesperado no servidor. Veja storage/logs.'], 500);
        }
    }
}
