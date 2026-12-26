<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Finance\CustomerSheetService;
use App\Services\Fiscal\FiscalNoteService;
use App\Services\Fiscal\Sefaz\SefazCertificate;
use App\Services\Pdv\BatchService;
use App\Services\Pdv\ConsignmentService;
use App\Services\Pdv\CounterService;
use App\Services\Pdv\DeliveryService;
use App\Services\Pdv\FiscalService;
use App\Services\Pdv\ImportService;
use App\Services\Pdv\LoyaltyService;
use App\Services\Pdv\MenuService;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\PickingService;
use App\Services\Pdv\PriceTableService;
use App\Services\Pdv\ProductionService;
use App\Services\Pdv\ProductStructureService;
use App\Services\Pdv\PurchaseOrderService;
use App\Services\Pdv\QuoteService;
use App\Services\Pdv\ReservationService;
use App\Services\Pdv\SalesReportService;
use App\Services\Pdv\StockService;
use App\Services\Pdv\TabService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * pdv {action}: permissions, open_register, movement, close_register, summary,
 * reopen_register, save_sale, get_sale, last_sale, cancel_sale, return_sale, credit_balance, customer_status, customer_sheet,
 * settings, settings_save (cashback), send_receipt, sales_report,
 * tabs, tab_get, tab_open, tab_update, tab_add_items, tab_item_status, tab_transfer, tab_close, tab_cancel, kitchen (mesas e comandas),
 * menu_settings, menu_settings_save, menu_requests, menu_accept, menu_reject (cardápio digital por QR Code),
 * picking_list, picking_request, picking_start, picking_finish, picking_cancel,
 * recipe_get, recipe_save, producible, production_orders, production_create, production_finish, production_cancel,
 * pricing, pricing_save, reprice (produção e formação de preço; reprice aplica com apply: true),
 * import_sheet (planilha de produtos, estoque ou clientes; prévia, e grava com apply: true; só admin),
 * deliveries, delivery_get, delivery_create, delivery_status, delivery_zones, delivery_zone_save, delivery_zone_delete,
 * delivery_settings, delivery_settings_save (delivery e retirada),
 * adjust_stock, transfer_stock, purchase_entry, stock_entries, inventory_count, restock_report,
 * purchase_orders, purchase_order_get, purchase_order_save, purchase_order_send, purchase_order_cancel,
 * purchase_order_receive, purchase_orders_from_restock, product_batches, kit_get, kit_save, variations,
 * variations_generate, reservations, reservation_create, reservation_cancel, stock_overview,
 * supplier_return, supplier_returns, save_store, delete_store, fiscal_issue (nfce_issue),
 * fiscal_refresh (nfce_refresh), fiscal_cancel (nfce_cancel), fiscal_correct, fiscal_disable, fiscal_disablements, fiscal_providers,
 * fiscal_branches, fiscal_branch_save, fiscal_operations, fiscal_operation_save, fiscal_notes, fiscal_note_save, fiscal_note_from_return, fiscal_note_delete,
 * fiscal_note_issue, fiscal_note_refresh, fiscal_note_cancel (notas avulsas, só administrador),
 * presale_send, presales, presale_take, presale_cancel (pré-venda), discount_request, discount_approval,
 * discount_pending, discount_decide (aprovação de desconto pelo gerente),
 * quote_save, quotes, quote_get, quote_send, quote_status (orçamentos),
 * consignment_save, consignments, consignment_get, consignment_close (consignado; o acerto é o save_sale com consignment_id),
 * price_tables, price_table_get, price_table_save, price_table_delete, price_table_for (tabelas de preço),
 * fiscal_certificate, fiscal_certificate_remove.
 */
class Pdv extends ServerFunction
{
    public function __construct(private readonly PdvService $pdv, private readonly FiscalService $fiscal, private readonly StockService $stock, private readonly PurchaseOrderService $purchases,
        private readonly BatchService $batches, private readonly ProductStructureService $structure, private readonly ReservationService $reservations,
        private readonly LoyaltyService $loyalty, private readonly SalesReportService $reports, private readonly TabService $tabs, private readonly MenuService $menu, private readonly DeliveryService $delivery,
        private readonly CounterService $counter, private readonly QuoteService $quotes, private readonly PriceTableService $priceTables,
        private readonly ConsignmentService $consignments, private readonly PickingService $picking, private readonly ProductionService $production,
        private readonly ImportService $imports) {}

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
                'tabs' => ['tabs' => $this->tabs->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null, (string) ($in['status'] ?? 'open'))],
                'tab_get' => ['tab' => $this->tabs->get($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'tab_open' => ['tab' => $this->tabs->open($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'tab_update' => ['tab' => $this->tabs->update($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), $in)],
                'tab_add_items' => ['tab' => $this->tabs->addItems($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (array) ($in['items'] ?? []))],
                'tab_item_status' => ['tab' => $this->tabs->setItemStatus($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['item_id'] ?? ''), (string) ($in['status'] ?? ''))],
                'tab_transfer' => ['tab' => $this->tabs->transfer($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (string) ($in['kind'] ?? 'table'), (string) ($in['number'] ?? ''))],
                'tab_close' => ['sale' => $this->tabs->close($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), $in)],
                'tab_cancel' => ['tab' => $this->tabs->cancel($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'kitchen' => ['items' => $this->tabs->kitchen($this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null)],
                'menu_settings' => ['menu' => $this->menu->settings($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'menu_settings_save' => ['menu' => $this->menu->save($this->admin($viewer, $in), ! empty($in['menu_enabled']), ! empty($in['renew']))],
                'menu_requests' => ['requests' => $this->menu->pending($this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null)],
                'menu_accept' => ['tab' => $this->menu->accept($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'menu_reject' => ['done' => $this->menu->reject($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? '')) ?? true],
                'picking_list' => ['orders' => $this->picking->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null, ! empty($in['done']))],
                'picking_request' => ['order' => $this->picking->request($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'picking_start' => ['order' => $this->picking->start($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'picking_finish' => ['order' => $this->picking->finish($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (array) ($in['counts'] ?? []), ! empty($in['partial']), ! empty($in['notify']))],
                'picking_cancel' => ['order' => $this->picking->cancel($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'recipe_get' => ['recipe' => $this->production->recipe($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['product_id'] ?? ''))],
                'recipe_save' => ['recipe' => $this->production->saveRecipe($this->admin($viewer, $in), (string) ($in['product_id'] ?? ''), (array) ($in['items'] ?? []))],
                'producible' => ['products' => $this->production->producible($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'production_orders' => ['orders' => $this->production->orders($this->tenant($viewer, $in['tenant_id'] ?? null), $in['status'] ?? null)],
                'production_create' => ['order' => $this->production->create($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'production_finish' => ['order' => $this->production->finish($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'production_cancel' => ['order' => $this->production->cancel($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'pricing' => ['pricing' => $this->production->pricing($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'pricing_save' => ['pricing' => $this->production->savePricing($this->admin($viewer, $in), (array) ($in['pricing'] ?? []))],
                'reprice' => $this->production->reprice($this->admin($viewer, $in), $in, ! empty($in['apply'])),
                'import_sheet' => $this->imports->run($viewer, $this->admin($viewer, $in), (string) ($in['kind'] ?? ''), (array) ($in['rows'] ?? []), ! empty($in['apply'])),
                'deliveries' => ['deliveries' => $this->delivery->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null, ! empty($in['done']))],
                'delivery_get' => ['delivery' => $this->delivery->get($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'delivery_create' => ['delivery' => $this->delivery->create($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'delivery_status' => ['delivery' => $this->delivery->setStatus($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (string) ($in['status'] ?? ''), $in)],
                'delivery_zones' => ['zones' => $this->delivery->zones($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'delivery_zone_save' => ['zones' => $this->delivery->saveZone($this->admin($viewer, $in), $in)],
                'delivery_zone_delete' => ['zones' => $this->delivery->deleteZone($this->admin($viewer, $in), (string) ($in['id'] ?? ''))],
                'delivery_settings' => ['settings' => $this->delivery->settings($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'delivery_settings_save' => ['settings' => $this->delivery->saveSettings($this->admin($viewer, $in), $in)],
                'send_receipt' => ['sent' => $this->pdv->sendReceipt($this->order($viewer, $in))],
                'sales_report' => ['report' => $this->reports->sales($this->reportTenant($viewer, $in), (string) ($in['from'] ?? ''), (string) ($in['to'] ?? ''), $in['store_id'] ?? null)],
                'customer_sheet' => ['sheet' => app(CustomerSheetService::class)->sheet($this->tenant($viewer, $in['tenant_id'] ?? null), $this->contact($viewer, $in))],
                'customer_status' => ['status' => $this->pdv->customerStatus($this->tenant($viewer, $in['tenant_id'] ?? null), $this->contact($viewer, $in))],
                'settings' => ['settings' => $this->loyalty->settings($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'presale_send' => ['presale' => $this->counter->presaleSend($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'presales' => ['presales' => $this->counter->presales($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in['store_id'] ?? null)],
                'presale_take' => ['presale' => $this->counter->presaleTake($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'presale_cancel' => ['ok' => $this->counter->presaleCancel($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'discount_request' => ['approval' => $this->counter->discountRequest($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'discount_approval' => ['approval' => $this->counter->discountApproval($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'discount_pending' => ['approvals' => $this->counter->discountPending($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null)), 'can_approve' => $this->counter->canApprove($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null))],
                'discount_decide' => ['approval' => $this->counter->discountDecide($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (bool) ($in['approve'] ?? false))],
                'consignment_save' => ['consignment' => $this->consignments->create($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'consignments' => ['consignments' => $this->consignments->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['status'] ?? null, isset($in['search']) ? trim((string) $in['search']) : null)],
                'consignment_get' => ['consignment' => $this->consignments->get($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'consignment_close' => ['consignment' => $this->consignments->close($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'quote_save' => ['quote' => $this->quotes->save($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'quotes' => ['quotes' => $this->quotes->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['status'] ?? null, isset($in['search']) ? trim((string) $in['search']) : null)],
                'quote_get' => ['quote' => $this->quotes->get($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'quote_send' => ['quote' => $this->quotes->send($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'quote_status' => ['quote' => $this->quotes->setStatus($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (string) ($in['status'] ?? ''))],
                'price_tables' => ['tables' => $this->priceTables->list($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'price_table_get' => ['table' => $this->priceTables->get($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'price_table_save' => ['table' => $this->priceTables->save($this->admin($viewer, $in), $in)],
                'price_table_delete' => ['ok' => $this->priceTables->delete($this->admin($viewer, $in), (string) ($in['id'] ?? ''))],
                'price_table_for' => ['table' => $this->priceTables->forContact($this->tenant($viewer, $in['tenant_id'] ?? null), $in['contact_id'] ?? null)],
                'settings_save' => ['settings' => $this->loyalty->save($this->admin($viewer, $in), $in)],
                'summary' => ['summary' => $this->pdv->summary($this->register($viewer, $in))],
                'stores_today' => ['stores' => $this->pdv->storesToday($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'save_sale' => ['sale' => $this->pdv->saveSale($viewer, ['tenant_id' => $this->tenant($viewer, $in['tenant_id'] ?? null)] + $in)],
                'cancel_sale' => ['sale' => $this->pdv->cancelSale($viewer, $this->order($viewer, $in), (string) ($in['reason'] ?? ''))],
                'adjust_stock' => ['product' => $this->pdv->adjustStock($viewer, (string) ($in['product_id'] ?? ''), (string) ($in['type'] ?? ''), (float) ($in['quantity'] ?? 0), $in['reason'] ?? null, $in['store_id'] ?? null,
                    ! empty($in['batch']) ? ['batch' => (string) $in['batch'], 'expiry_date' => $in['expiry_date'] ?? null, 'manufactured_at' => $in['manufactured_at'] ?? null] : null)],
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
                'purchase_order_receive' => ['order' => $this->purchases->receive($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''), (array) ($in['items'] ?? []), ['nf_key' => $in['nf_key'] ?? null, 'nf_number' => $in['nf_number'] ?? null, 'conference' => $in['conference'] ?? null])],
                'purchase_orders_from_restock' => ['orders' => $this->purchases->fromRestock($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), isset($in['product_ids']) ? (array) $in['product_ids'] : null)],
                'product_batches' => ['batches' => $this->batches->list($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['product_id'] ?? ''), (bool) ($in['open'] ?? false))],
                'kit_get' => ['kit' => $this->structure->kit($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['kit_id'] ?? ''))],
                'kit_save' => ['kit' => $this->structure->saveKit($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['kit_id'] ?? ''), (array) ($in['items'] ?? []))],
                'variations' => ['variations' => $this->structure->variations($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['parent_id'] ?? ''))],
                'variations_generate' => ['variations' => $this->structure->generateVariations($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['parent_id'] ?? ''), (array) ($in['options'] ?? []))],
                'reservations' => ['reservations' => $this->reservations->list($this->tenant($viewer, $in['tenant_id'] ?? null), $in['status'] ?? 'active', $in['contact_id'] ?? null, $in['product_id'] ?? null)],
                'reservation_create' => ['reservation' => $this->reservations->create($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'reservation_cancel' => ['reservation' => $this->reservations->cancel($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? ''))],
                'stock_overview' => $this->overview($this->tenant($viewer, $in['tenant_id'] ?? null)),
                'supplier_return' => ['return' => $this->stock->supplierReturn($viewer, $this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'supplier_returns' => ['returns' => $this->stock->supplierReturns($this->tenant($viewer, $in['tenant_id'] ?? null), (int) ($in['limit'] ?? 50))],
                'save_store' => ['store' => $this->pdv->saveStore($this->tenant($viewer, $in['tenant_id'] ?? null), $in)],
                'delete_store' => ['done' => $this->pdv->deleteStore($this->tenant($viewer, $in['tenant_id'] ?? null), (string) ($in['id'] ?? '')) ?? true],
                // Os nomes nfce_* ficaram por compatibilidade; o modelo da nota vai no campo "model".
                'nfce_issue', 'fiscal_issue' => ['fiscal' => $this->fiscal->issue($this->order($viewer, $in), $in['document'] ?? null, (string) ($in['model'] ?? 'nfce'), (array) ($in['destinatario'] ?? []))],
                'nfce_refresh', 'fiscal_refresh' => ['fiscal' => $this->fiscal->refresh($this->order($viewer, $in))],
                'nfce_cancel', 'fiscal_cancel' => ['fiscal' => $this->fiscal->cancel($this->order($viewer, $in), (string) ($in['reason'] ?? ''))],
                'fiscal_correct' => ['fiscal' => $this->fiscal->correct($this->order($viewer, $in), (string) ($in['text'] ?? ''))],
                'fiscal_disable' => ['disablement' => $this->fiscal->disable($this->tenant($viewer, $in['tenant_id'] ?? null), $viewer->id ?: null, (string) ($in['model'] ?? ''), (string) ($in['serie'] ?? ''), (int) ($in['from'] ?? 0), (int) ($in['to'] ?? 0), (string) ($in['reason'] ?? ''), ($in['store_id'] ?? null) ?: null)],
                'fiscal_disablements' => ['disablements' => $this->fiscal->disablements($this->tenant($viewer, $in['tenant_id'] ?? null))],
                'fiscal_certificate' => ['certificate' => app(SefazCertificate::class)->store($this->admin($viewer, $in), (string) ($in['pfx'] ?? ''), (string) ($in['password'] ?? ''))],
                'fiscal_certificate_remove' => ['certificate' => app(SefazCertificate::class)->remove($this->admin($viewer, $in))],
                'fiscal_test' => ['test' => $this->fiscal->test($this->admin($viewer, $in))],
                'fiscal_logo' => ['logo' => $this->fiscal->sendLogo($this->admin($viewer, $in), isset($in['png']) ? (string) $in['png'] : null)],
                'fiscal_providers' => ['providers' => $this->fiscal->providers(), 'provider' => $this->providerOf($viewer, $in)],
                'fiscal_branches' => ['branches' => $this->fiscal->branches($this->admin($viewer, $in))],
                'fiscal_branch_save' => ['branch' => $this->fiscal->saveBranch($this->admin($viewer, $in), (string) ($in['store_id'] ?? ''), (array) ($in['branch'] ?? []))],
                'fiscal_operations' => ['operations' => app(FiscalNoteService::class)->operations($this->admin($viewer, $in))],
                'fiscal_operation_save' => ['operation' => app(FiscalNoteService::class)->saveOperation($this->admin($viewer, $in), (array) ($in['operation'] ?? []))],
                'fiscal_notes' => ['notes' => app(FiscalNoteService::class)->notes($this->admin($viewer, $in), isset($in['status']) ? (string) $in['status'] : null)],
                'fiscal_note_save' => ['note' => app(FiscalNoteService::class)->save($viewer, $this->admin($viewer, $in), (array) ($in['note'] ?? []))],
                'fiscal_note_from_return' => ['note' => app(FiscalNoteService::class)->fromSupplierReturn($viewer, $this->admin($viewer, $in), (string) ($in['return_id'] ?? ''))],
                'fiscal_note_delete' => ['deleted' => app(FiscalNoteService::class)->delete($this->admin($viewer, $in), (string) ($in['id'] ?? ''))],
                'fiscal_note_issue' => ['note' => app(FiscalNoteService::class)->issue($viewer, $this->admin($viewer, $in), (string) ($in['id'] ?? ''))],
                'fiscal_note_refresh' => ['note' => app(FiscalNoteService::class)->refresh($viewer, $this->admin($viewer, $in), (string) ($in['id'] ?? ''))],
                'fiscal_note_cancel' => ['note' => app(FiscalNoteService::class)->cancel($viewer, $this->admin($viewer, $in), (string) ($in['id'] ?? ''), (string) ($in['reason'] ?? ''))],
                default => $this->fail('Ação inválida.'),
            } + ['success' => true];
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Números que as telas de produto e o PDV mostram ao lado do estoque. */
    private function overview(string $tenantId): array
    {
        return [
            'reserved' => (object) $this->reservations->reservedByProduct($tenantId),
            'kits' => (object) $this->structure->kitsAvailability($tenantId),
            'batches' => (object) $this->batches->openCounts($tenantId),
        ];
    }

    /**
     * Provedor fiscal escolhido pela empresa, para a tela saber quais modelos
     * oferecer. Vale mesmo com a emissão desativada: aí a tela mostra os modelos
     * e a emissão é que avisa para ativar em Configurações › Fiscal.
     */
    private function providerOf(Viewer $viewer, array $in): ?string
    {
        return DB::table('fiscal_config')->where('tenant_id', $this->tenant($viewer, $in['tenant_id'] ?? null))->whereNull('store_id')->value('nfe_provider');
    }

    private function tenant(Viewer $viewer, ?string $tenantId): string
    {
        $tenantId = $tenantId ?: $viewer->primaryTenantId();
        if (! $tenantId || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Empresa não encontrada.', 403);
        }

        return $tenantId;
    }

    private function reportTenant(Viewer $viewer, array $in): string
    {
        $tenantId = $this->tenant($viewer, $in['tenant_id'] ?? null);
        if (! $this->pdv->permissions($viewer, $tenantId)['can_view_reports']) {
            $this->fail('Você não tem permissão para ver relatórios.', 403);
        }

        return $tenantId;
    }

    private function admin(Viewer $viewer, array $in): string
    {
        $tenantId = $this->tenant($viewer, $in['tenant_id'] ?? null);
        if (! $viewer->isAdminOf($tenantId)) {
            $this->fail('Só o administrador da empresa pode mudar esta configuração.', 403);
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
