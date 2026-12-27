<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\DataException;
use App\Data\Viewer;
use App\Services\Sst\SstBilling;
use App\Services\Sst\SstProviders;
use App\Services\Sst\SstQuotes;
use Illuminate\Http\Request;

/**
 * sst-billing {action, tenant_id, ...}
 *
 * Contratos: contracts, contract_save, contract_delete. Pré-faturamento: billings (period), generate,
 * billing_save, bill (lança em Contas a receber; send manda o resumo pelo WhatsApp),  billing_cancel, nfse (emite a NFS-e do faturamento lançado).
 * Repasse aos credenciados: payouts (period), payout (provider_id, period, due_date).
 * Propostas: quotes, quote_save, quote_send, quote_delete. Só administradores e gerentes.
 */
class SstBillingFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
        if (! $tenantId || ! ($viewer->isSuperAdmin || Access::manages($viewer, $tenantId))) {
            $this->fail('Só administradores e gerentes cuidam do faturamento.', 403);
        }
        $id = (string) ($in['id'] ?? '');
        $period = (string) ($in['period'] ?? now()->format('Y-m'));
        try {
            return match ((string) ($in['action'] ?? '')) {
                'contracts' => ['contracts' => SstBilling::contracts($tenantId, ($in['company_id'] ?? null) ?: null)],
                'contract_save' => ['contract' => SstBilling::saveContract($viewer, $tenantId, $in)],
                'contract_delete' => ['result' => SstBilling::deleteContract($tenantId, $id)],
                'billings' => SstBilling::billings($tenantId, $period),
                'generate' => SstBilling::generate($tenantId, $period, array_values(array_filter((array) ($in['contract_ids'] ?? []), 'is_string'))),
                'billing_save' => SstBilling::saveBilling($tenantId, $id, array_values((array) ($in['items'] ?? [])), $in['due_date'] ?? null),
                'bill' => SstBilling::bill($viewer, $tenantId, $id, (bool) ($in['send'] ?? false)),
                'billing_cancel' => SstBilling::cancel($tenantId, $id),
                'nfse' => SstBilling::nfse($viewer, $tenantId, $id),
                'payouts' => SstProviders::payouts($tenantId, $period),
                'payout' => SstProviders::payout($viewer, $tenantId, (string) ($in['provider_id'] ?? ''), $period, $in['due_date'] ?? null),
                'quotes' => ['quotes' => SstQuotes::list($tenantId)],
                'quote_save' => ['quote' => SstQuotes::save($viewer, $tenantId, $in)],
                'quote_send' => SstQuotes::send($viewer, $tenantId, $id, (bool) ($in['whatsapp'] ?? false)),
                'quote_delete' => SstQuotes::delete($tenantId, $id),
                default => $this->fail('Ação inválida.', 400),
            };
        } catch (DataException $e) {
            $this->fail($e->getMessage(), $e->status);
        }
    }
}
