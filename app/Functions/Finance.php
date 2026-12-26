<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Finance\BusinessPanelService;
use App\Services\Finance\CustomerSheetService;
use App\Services\Finance\FinanceReportService;
use App\Services\Finance\FinanceService;
use App\Services\Finance\LedgerService;
use App\Services\Finance\ReconcileService;
use App\Services\Fiscal\AccountantService;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * finance {action}: categories, category_save, category_delete, receivable_category,
 * payables, payable_save, payable_pay, payable_cancel, payable_reopen,
 * recurring, recurring_save, recurring_delete, settings, settings_save, alert_preview,
 * accounts, account_save, account_delete, statement, transaction_save, transfer, transaction_delete (caixa e bancos),
 * card_fees, card_fees_save (taxa da maquininha), customer_sheet (ficha financeira do cliente),
 * bank_import, bank_lines, bank_match, bank_create, bank_pay, bank_ignore, bank_undo, bank_clear (conciliação do extrato OFX),
 * panel (painel do dono: vendas do dia e do mês, contas do dia, saldo e estoque baixo),
 * dre, cashflow (relatórios: DRE gerencial, também por centro de custo, e fluxo de caixa realizado e projetado),
 * cost_centers, cost_center_save, cost_center_delete, receivable_cost_center (centros de custo).
 * Só o administrador da empresa usa o Financeiro.
 */
class Finance extends ServerFunction
{
    public function __construct(private readonly FinanceService $finance, private readonly LedgerService $ledger, private readonly CustomerSheetService $sheets,
        private readonly ReconcileService $reconcile, private readonly FinanceReportService $reports,
        private readonly BusinessPanelService $panel) {}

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
                'accounts' => ['accounts' => $this->ledger->accounts($tenantId)],
                'account_save' => ['account' => $this->ledger->saveAccount($tenantId, $in)],
                'account_delete' => ['result' => $this->ledger->deleteAccount($tenantId, $id)],
                'statement' => $this->ledger->statement($tenantId, $id, $in['from'] ?? null, $in['to'] ?? null),
                'transaction_save' => ['transaction' => $this->ledger->addManual($tenantId, $viewer->id, $in)],
                'transfer' => ['success' => $this->ledger->transfer($tenantId, $viewer->id, $in)],
                'card_fees' => ['fees' => $this->ledger->cardFees($tenantId)],
                'card_fees_save' => ['fees' => $this->ledger->saveCardFees($tenantId, (array) ($in['fees'] ?? []))],
                'customer_sheet' => ['sheet' => $this->sheets->sheet($tenantId, (string) ($in['contact_id'] ?? ''))],
                'bank_import' => $this->reconcile->import($tenantId, (string) ($in['account_id'] ?? ''), (string) ($in['content'] ?? ''), $viewer->id),
                'bank_lines' => $this->reconcile->lines($tenantId, (string) ($in['account_id'] ?? ''), (string) ($in['status'] ?? 'pending'), $in['from'] ?? null, $in['to'] ?? null),
                'bank_match' => ['line' => $this->reconcile->match($tenantId, $id, (string) ($in['transaction_id'] ?? ''), $viewer->id)],
                'bank_create' => ['line' => $this->reconcile->create($tenantId, $id, $viewer->id, $in)],
                'bank_pay' => ['line' => $this->reconcile->payPayable($tenantId, $id, (string) ($in['payable_id'] ?? ''), $viewer->id)],
                'bank_ignore' => ['line' => $this->reconcile->ignore($tenantId, $id, $viewer->id)],
                'bank_undo' => ['line' => $this->reconcile->undo($tenantId, $id)],
                'panel' => ['panel' => $this->panel->summary($tenantId, $in['date'] ?? null)],
                'accountant_links' => ['links' => app(AccountantService::class)->links($tenantId)],
                'accountant_link_create' => ['link' => app(AccountantService::class)->createLink($tenantId, $viewer->id ?: null, $in)],
                'accountant_link_revoke' => ['success' => app(AccountantService::class)->revokeLink($tenantId, $id)],
                'dre' => $this->reports->dre($tenantId, $in['from'] ?? null, $in['to'] ?? null, $this->finance->costCenter($tenantId, $in['cost_center_id'] ?? null)),
                'cost_centers' => ['cost_centers' => $this->finance->costCenters($tenantId)],
                'cost_center_save' => ['cost_center' => $this->finance->saveCostCenter($tenantId, $in)],
                'cost_center_delete' => ['result' => $this->finance->deleteCostCenter($tenantId, $id)],
                'receivable_cost_center' => ['success' => $this->finance->setReceivableCostCenter($tenantId, $id, $in['cost_center_id'] ?? null)],
                'cashflow' => $this->reports->cashflow($tenantId, (int) ($in['days'] ?? 90), (int) ($in['past_months'] ?? 6)),
                'bank_clear' => ['removed' => $this->reconcile->clearPending($tenantId, (string) ($in['account_id'] ?? ''))],
                'transaction_delete' => ['success' => $this->ledger->deleteTransaction($tenantId, $id)],
                default => $this->fail('Ação desconhecida.'),
            };
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }
}
