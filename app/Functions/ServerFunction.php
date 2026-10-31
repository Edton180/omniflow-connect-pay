<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Ação do servidor chamada pelas telas em POST /api/functions/{nome}.
 * Devolve um array (vira JSON) ou uma resposta pronta.
 */
abstract class ServerFunction
{
    /** Exige login? */
    protected bool $requiresAuth = true;

    abstract public function handle(Request $request, Viewer $viewer): array|Response;

    public function requiresAuth(): bool
    {
        return $this->requiresAuth;
    }

    protected function fail(string $message, int $status = 200, array $extra = []): never
    {
        throw new FunctionException($message, $status, $extra);
    }

    protected function requireSuperAdmin(Viewer $viewer): void
    {
        if (! $viewer->isSuperAdmin) {
            $this->fail('Acesso negado. Apenas o administrador do sistema.', 403);
        }
    }

    protected function requireAdmin(Viewer $viewer, ?string $tenantId = null): void
    {
        if ($viewer->isSuperAdmin) {
            return;
        }
        if ($tenantId !== null ? ! $viewer->isAdminOf($tenantId) : ! $viewer->adminTenantIds) {
            $this->fail('Apenas administradores podem fazer isso.', 403);
        }
    }
}
