<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Tef\TefException;
use App\Services\Tef\TefManager;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * tef {action}: providers, terminals, save_terminal, delete_terminal, test_terminal,
 * start, status, cancel, refund, undo, reprint, admin, pending, by_order, reconcile, reconciliation.
 * Ver docs/pdv/tef.md.
 */
class Tef extends ServerFunction
{
    public function __construct(private readonly TefManager $tef) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $action = (string) ($in['action'] ?? '');
        try {
            $tenant = fn () => $this->tenant($viewer, $in['tenant_id'] ?? null);

            return match ($action) {
                'providers' => ['providers' => $this->tef->providers()],
                'terminals' => ['terminals' => $this->tef->terminals($tenant(), $in['store_id'] ?? null, (bool) ($in['only_active'] ?? false))],
                'save_terminal' => ['terminal' => $this->tef->saveTerminal($viewer, $this->adminTenant($viewer, $in), $in)],
                'delete_terminal' => ['done' => $this->tef->deleteTerminal($this->adminTenant($viewer, $in), (string) ($in['id'] ?? '')) ?? true],
                'test_terminal' => ['result' => $this->tef->testTerminal($this->adminTenant($viewer, $in), (string) ($in['id'] ?? ''))],
                'start' => ['transaction' => $this->tef->start($viewer, $tenant(), $in)],
                'status' => ['transaction' => $this->tef->status($tenant(), (string) ($in['id'] ?? ''))],
                'cancel' => ['transaction' => $this->tef->cancel($viewer, $tenant(), (string) ($in['id'] ?? ''), (string) ($in['reason'] ?? ''))],
                'refund' => ['transaction' => $this->tef->refund($viewer, $tenant(), (string) ($in['id'] ?? ''), (float) ($in['amount'] ?? 0), (string) ($in['reason'] ?? ''))],
                'undo' => ['transaction' => $this->tef->undo($viewer, $tenant(), (string) ($in['id'] ?? ''), (string) ($in['reason'] ?? ''))],
                'reprint' => ['receipts' => $this->tef->reprint($tenant(), (string) ($in['id'] ?? ''))],
                'admin' => ['result' => $this->tef->admin($tenant(), (string) ($in['terminal_id'] ?? ''), (string) ($in['operation'] ?? ''))],
                'pending' => ['transactions' => $this->tef->pending($tenant(), $in['register_id'] ?? null)],
                'by_order' => ['transactions' => $this->tef->byOrder($tenant(), $this->order($viewer, $in))],
                'reconcile' => $this->tef->reconcile($this->adminTenant($viewer, $in), (string) ($in['date'] ?? ''), $in['terminal_id'] ?? null),
                'reconciliation' => ['report' => $this->tef->reconciliation($tenant(), (string) ($in['date'] ?? ''))],
                default => $this->fail('Ação inválida.'),
            } + ['success' => true];
        } catch (TefException|InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function tenant(Viewer $viewer, ?string $tenantId): string
    {
        $tenantId = $tenantId ?: $viewer->primaryTenantId();
        if (! $tenantId || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Empresa não encontrada.', 403);
        }

        return $tenantId;
    }

    /** Cadastrar maquininha é coisa de administrador. */
    private function adminTenant(Viewer $viewer, array $in): string
    {
        $tenantId = $this->tenant($viewer, $in['tenant_id'] ?? null);
        $this->requireAdmin($viewer, $tenantId);

        return $tenantId;
    }

    private function order(Viewer $viewer, array $in): string
    {
        $tenant = DB::table('service_orders')->where('id', (string) ($in['id'] ?? ''))->value('tenant_id');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Venda não encontrada.', 404);
        }

        return (string) $in['id'];
    }
}
