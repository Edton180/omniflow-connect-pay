<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Finance\FinanceService;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * finance {action}: categories, category_save, category_delete, receivable_category,
 * payables, payable_save, payable_pay, payable_cancel, payable_reopen,
 * recurring, recurring_save, recurring_delete, settings, settings_save, alert_preview.
 * Só o administrador da empresa usa o Financeiro.
 */
class Finance extends ServerFunction
{
    public function __construct(private readonly FinanceService $finance) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
        if (! $tenantId || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Empresa não encontrada.', 403);
        }
        if (! $viewer->isAdminOf($tenantId)) {
            $this->fail('Só o administrador da empresa pode usar o Financeiro.', 403);
        }
        $id = (string) ($in['id'] ?? '');
        try {
            return match ((string) ($in['action'] ?? '')) {
                'categories' => ['categories' => $this->finance->categories($tenantId)],
                'category_save' => ['category' => $this->finance->saveCategory($tenantId, $in)],
                'category_delete' => ['result' => $this->finance->deleteCategory($tenantId, $id)],
                'receivable_category' => ['success' => $this->finance->setReceivableCategory($tenantId, $id, $in['category_id'] ?? null)],
                'payables' => $this->finance->payables($tenantId, $in),
                'payable_save' => ['payables' => $this->finance->savePayable($viewer, $tenantId, $in)],
                'payable_pay' => ['payable' => $this->finance->payPayable($tenantId, $id, $in)],
                'payable_cancel' => ['payable' => $this->finance->cancelPayable($tenantId, $id)],
                'payable_reopen' => ['payable' => $this->finance->reopenPayable($tenantId, $id)],
                'recurring' => ['recurring' => $this->finance->recurring($tenantId)],
                'recurring_save' => ['recurring' => $this->finance->saveRecurring($tenantId, $in)],
                'recurring_delete' => ['success' => $this->finance->deleteRecurring($tenantId, $id)],
                'settings' => ['settings' => $this->finance->settings($tenantId)],
                'settings_save' => ['settings' => $this->finance->saveSettings($tenantId, $in)],
                'alert_preview' => ['text' => $this->finance->alertText($tenantId)],
                default => $this->fail('Ação desconhecida.'),
            };
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }
}
