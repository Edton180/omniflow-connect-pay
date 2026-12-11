<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\PurchaseOrderService;
use App\Services\Pdv\StockService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * pdv {action}: permissions, open_register, movement, close_register, summary,
 * reopen_register, save_sale, get_sale, last_sale, cancel_sale, return_sale, credit_balance,
 * adjust_stock, transfer_stock, purchase_entry, stock_entries, inventory_count, restock_report,
 * purchase_orders, purchase_order_get, purchase_order_save, purchase_order_send, purchase_order_cancel,
 * purchase_order_receive, purchase_orders_from_restock, save_store, delete_store, fiscal_issue (nfce_issue),
 * fiscal_refresh (nfce_refresh), fiscal_cancel (nfce_cancel), fiscal_correct, fiscal_disable, fiscal_disablements, fiscal_providers.
 */
class Pdv extends ServerFunction
{
    public function __construct(private readonly PdvService $pdv, private readonly FiscalService $fiscal, private readonly StockService $stock, private readonly PurchaseOrderService $purchases) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $action = (string) ($in['action'] ?? '');
        try {
            return match ($action) {
                'permissions' => ['permissions' => $this->pdv->permissions($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null))],
                'open_register' => ['register' => $this->pdv->openRegister($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['store_id'] ?? ''), (float) ($in['opening_balance'] ?? 0))],
                'movement' => ['movement' => $this->pdv->movement($viewer, $this->register($viewer, $in), (string) ($in['type'] ?? ''), (float) ($in['amount'] ?? 0), (string) ($in['reason'] ?? ''))],
                'close_register' => ['summary' => $this->pdv->closeRegister($viewer, $this->register($viewer, $in), (float) ($in['closing_balance'] ?? 0), $in['notes'] ?? null, (array) ($in['counted_by_method'] ?? []))],
                'reopen_register' => ['summary' => $this->pdv->reopenRegister($viewer, $this->register($viewer, $in))],
                'last_sale' => ['sale' => $this->pdv->lastSale($this->register($viewer, $in))],
                'get_sale' => ['sale' => $this->pdv->sale($this->order($viewer, $in))],
                'return_sale' => $this->pdv->returnSale($viewer, $this->order($viewer, $in), (array) ($in['items'] ?? []), (string) ($in['refund'] ?? ''), $in['reason'] ?? null, $in['register_id'] ?? null),
                'credit_balance' => ['balance' => $this->pdv->creditBalance($this->tenant($viewer, $in['tenant_id'] ?? null), $this->contact($viewer, $in))],
                'summary' => ['summary' => $this->pdv->summary($this->register($viewer, $in))],
                'stores_today' => ['stores' => $this->pdv->storesToday($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'save_sale' => ['sale' => $this->pdv->saveSale($viewer, ['tenant_id' => $this->tenant($viewer, $in['tenant_id'] ?? null)] + $in)],
                'cancel_sale' => ['sale' => $this->pdv->cancelSale($viewer, $this->order($viewer, $in), (string) ($in['reason'] ?? ''))],
                'adjust_stock' => ['product' => $this->pdv->adjustStock($viewer, (string) ($in['product_id'] ?? ''), (string) ($in['type'] ?? ''), (float) ($in['quantity'] ?? 0), $in['reason'] ?? null, $in['store_id'] ?? null)],
                'transfer_stock' => ['done' => $this->pdv->transferStock($viewer, (string) ($in['product_id'] ?? ''), (string) ($in['from_store_id'] ?? ''), (string) ($in['to_store_id'] ?? ''), (float) ($in['quantity'] ?? 0)) ?? true],
                'purchase_entry' => ['entry' => $this->stock->purchaseEntry($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'stock_entries' => ['entries' => $this->stock->entries($this->tenant($viewer, $in['tenant_id'] ?? null), (int) ($in['limit'] ?? 50))],
                'inventory_count' => ['count' => $this->stock->inventoryCount($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null, (array) ($in['counts'] ?? []), $in['notes'] ?? null)],
                'restock_report' => ['report' => $this->stock->restockReport($this->tenant($viewer, $in['tenant_id'] ?? null), (int) ($in['expiry_days'] ?? 30))],
                'purchase_orders' => ['orders' => $this->purchases->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['status'] ?? null)],
                'purchase_order_get' => ['order' => $this->purchases->get($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'purchase_order_save' => ['order' => $this->purchases->save($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'purchase_order_send' => ['order' => $this->purchases->send($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'purchase_order_cancel' => ['order' => $this->purchases->cancel($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'purchase_order_receive' => ['order' => $this->purchases->receive($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (array) ($in['items'] ?? []), ['nf_key' => $in['nf_key'] ?? null, 'nf_number' => $in['nf_number'] ?? null])],
                'purchase_orders_from_restock' => ['orders' => $this->purchases->fromRestock($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), isset($in['product_ids']) ? (array) $in['product_ids'] : null)],
                'save_store' => ['store' => $this->pdv->saveStore($this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'delete_store' => ['done' => $this->pdv->deleteStore($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? '')) ?? true],
                // Os nomes nfce_* ficaram por compatibilidade; o modelo da nota vai no campo "model".
                'nfce_issue', 'fiscal_issue' => ['fiscal' => $this->fiscal->issue($this->order($viewer, $in), $in['document'] ?? null, (string) ($in['model'] ?? 'nfce'), (array) ($in['destinatario'] ?? []))],
                'nfce_refresh', 'fiscal_refresh' => ['fiscal' => $this->fiscal->refresh($this->order($viewer, $in))],
                'nfce_cancel', 'fiscal_cancel' => ['fiscal' => $this->fiscal->cancel($this->order($viewer, $in), (string) ($in['reason'] ?? ''))],
                'fiscal_correct' => ['fiscal' => $this->fiscal->correct($this->order($viewer, $in), (string) ($in['text'] ?? ''))],
                'fiscal_disable' => ['disablement' => $this->fiscal->disable($this->tenant($viewer, $in['tenant_id'] ?? null), $viewer->id ?: null, (string) ($in['model'] ?? ''), (string) ($in['serie'] ?? ''), (int) ($in['from'] ?? 0), (int) ($in['to'] ?? 0), (string) ($in['reason'] ?? ''))],
                'fiscal_disablements' => ['disablements' => $this->fiscal->disablements($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'fiscal_providers' => ['providers' => $this->fiscal->providers(), 'provider' => $this->providerOf($viewer, $in)],
                default => $this->fail('Ação inválida.'),
            } + ['success' => true];
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /**
     * Provedor fiscal escolhido pela empresa, para a tela saber quais modelos
     * oferecer. Vale mesmo com a emissão desativada: aí a tela mostra os modelos
     * e a emissão é que avisa para ativar em Configurações › Fiscal.
     */
    private function providerOf(Viewer $viewer, array $in): ?string
    {
        return DB::table('fiscal_config')->where('tenant_id', $this->tenant($viewer, $in['tenant_id'] ?? null))->value('nfe_provider');
    }

    private function tenant(Viewer $viewer, ?string $tenantId): string
    {
        $tenantId = $tenantId ?: $viewer->primaryTenantId();
        if (! $tenantId || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Empresa não encontrada.', 403);
        }

        return $tenantId;
    }

    private function register(Viewer $viewer, array $in): string
    {
        $tenant = DB::table('cash_registers')->where('id', (string) ($in['register_id'] ?? ''))->value('tenant_id');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Caixa não encontrado.', 404);
        }

        return (string) $in['register_id'];
    }

    private function contact(Viewer $viewer, array $in): string
    {
        $tenant = DB::table('contacts')->where('id', (string) ($in['contact_id'] ?? ''))->value('tenant_id');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Cliente não encontrado.', 404);
        }

        return (string) $in['contact_id'];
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
