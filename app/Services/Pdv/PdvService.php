<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Events\EventBus;
use App\Services\Finance\LedgerService;
use App\Services\Outbound\OutboundService;
use App\Services\Tef\TefException;
use App\Services\Tef\TefManager;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * PDV feito pelo servidor: grava a venda numa transação, baixa e devolve estoque,
 * gera as parcelas de crediário (carnê, boleto, crédito da loja) em Contas a Receber,
 * respeita as permissões do operador e calcula o fechamento de caixa por forma de pagamento.
 */
class PdvService
{
    /** Formas que ficam em Contas a Receber (o cliente paga depois). */
    public const ON_ACCOUNT = ['carne', 'boleto', 'internal_credit'];

    public const METHODS = ['pix_gateway', 'pix_manual', 'credit_card', 'debit_card', 'cash', 'carne', 'boleto', 'transfer', 'credit_installments', 'internal_credit', 'store_credit'];

    /** Como devolver o dinheiro numa devolução: crédito na loja, dinheiro do caixa ou estorno no cartão. */
    public const REFUNDS = ['store_credit', 'cash', 'card'];

    private const PERMISSIONS = ['can_create_sale', 'can_cancel_sale', 'can_give_discount', 'can_view_reports', 'can_change_payment', 'can_change_price', 'can_card_without_tef'];

    /** Formas capturadas pela maquininha (TEF). */
    public const CARD_METHODS = ['credit_card', 'credit_installments', 'debit_card'];

    /** Forma do PDV → forma que a maquininha captura. */
    public const CARD_TEF = ['credit_card' => 'credit', 'credit_installments' => 'credit', 'debit_card' => 'debit'];

    /** Permissões do operador. Administradores e quem não tem regra cadastrada podem tudo. */
    public function permissions(Viewer $viewer, string $tenantId): array
    {
        $all = array_fill_keys(self::PERMISSIONS, true);
        if ($viewer->isAdminOf($tenantId)) {
            return $all;
        }
        $row = DB::table('pdv_permissions')->where('user_id', $viewer->id)->where('tenant_id', $tenantId)->first();
        if (! $row) {
            return $all;
        }
        $perms = array_map(fn ($k) => (bool) ($row->{$k} ?? false), array_combine(self::PERMISSIONS, self::PERMISSIONS));
        // Limite de desconto (% da venda) de quem pode dar desconto; vazio = sem limite
        $perms['max_discount_percent'] = isset($row->max_discount_percent) ? (float) $row->max_discount_percent : null;

        return $perms;
    }

    private function need(Viewer $viewer, string $tenantId, string $perm, string $message): void
    {
        if (! $this->permissions($viewer, $tenantId)[$perm]) {
            throw new InvalidArgumentException($message);
        }
    }

    // ------------------------------------------------------------------ caixa

    public function openRegister(Viewer $viewer, string $tenantId, string $storeId, float $opening): array
    {
        $this->store($tenantId, $storeId);
        if (DB::table('cash_registers')->where('store_id', $storeId)->where('status', 'open')->exists()) {
            throw new InvalidArgumentException('Já existe um caixa aberto nesta loja.');
        }
        $id = Schema::newId();
        DB::table('cash_registers')->insert([
            'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId, 'opened_by' => $viewer->id,
            'opened_at' => $this->now(), 'opening_balance' => max(0, $opening), 'status' => 'open', 'created_at' => $this->now(),
        ]);

        return (array) DB::table('cash_registers')->find($id);
    }

    public function movement(Viewer $viewer, string $registerId, string $type, float $amount, string $reason): array
    {
        $reg = $this->openRegisterRow($registerId);
        if (! in_array($type, ['withdrawal', 'supplement'], true) || $amount <= 0) {
            throw new InvalidArgumentException('Informe o tipo (sangria ou suprimento) e um valor maior que zero.');
        }
        if ($type === 'withdrawal' && $amount > $this->summary($registerId)['expected_cash'] + 0.001) {
            throw new InvalidArgumentException('A sangria é maior que o dinheiro em caixa.');
        }
        $id = Schema::newId();
        DB::table('cash_movements')->insert([
            'id' => $id, 'cash_register_id' => $reg->id, 'type' => $type, 'amount' => round($amount, 2),
            'reason' => $reason ?: null, 'created_by' => $viewer->id, 'created_at' => $this->now(),
        ]);

        return (array) DB::table('cash_movements')->find($id);
    }

    /**
     * Fecha o caixa. $byMethod traz o valor conferido de cada forma de pagamento (dinheiro, cartões, Pix...);
     * o dinheiro conferido é o que vale para a diferença da gaveta.
     */
    public function closeRegister(Viewer $viewer, string $registerId, float $counted, ?string $notes, array $byMethod = []): array
    {
        $reg = $this->openRegisterRow($registerId);
        $s = $this->summary($registerId);
        $countedByMethod = [];
        foreach ($byMethod as $m => $v) {
            if (in_array($m, self::METHODS, true) && is_numeric($v)) {
                $countedByMethod[$m] = round(max(0, (float) $v), 2);
            }
        }
        if (isset($countedByMethod['cash'])) {
            $counted = $countedByMethod['cash'];
        }
        DB::table('cash_registers')->where('id', $reg->id)->update([
            'status' => 'closed', 'closed_by' => $viewer->id, 'closed_at' => $this->now(),
            'closing_balance' => round($counted, 2), 'expected_balance' => $s['expected_cash'],
            'difference' => round($counted - $s['expected_cash'], 2), 'notes' => $notes ?: null,
            'counted_by_method' => $countedByMethod ? json_encode($countedByMethod) : null,
        ]);
        $summary = $this->summary($registerId);
        app(LedgerService::class)->postRegisterClose($registerId, $summary);

        return $summary;
    }

    /** Reabre um caixa fechado para corrigir lançamentos (só administrador e se a loja não tiver outro caixa aberto). */
    public function reopenRegister(Viewer $viewer, string $registerId): array
    {
        $reg = DB::table('cash_registers')->where('id', $registerId)->first();
        if (! $reg || $reg->status !== 'closed') {
            throw new InvalidArgumentException('Caixa não encontrado ou já está aberto.');
        }
        if (! $viewer->isAdminOf($reg->tenant_id)) {
            throw new InvalidArgumentException('Só o administrador da empresa pode reabrir um caixa.');
        }
        if (DB::table('cash_registers')->where('store_id', $reg->store_id)->where('status', 'open')->exists()) {
            throw new InvalidArgumentException('Feche o caixa aberto desta loja antes de reabrir outro.');
        }
        DB::table('cash_registers')->where('id', $reg->id)->update([
            'status' => 'open', 'closed_by' => null, 'closed_at' => null, 'closing_balance' => null,
            'expected_balance' => null, 'difference' => null, 'counted_by_method' => null,
        ]);
        app(LedgerService::class)->removeSource('pdv_close', $reg->id);

        return $this->summary($registerId);
    }

    /** Painel do dia: cada loja ativa com o caixa aberto (ou o último do dia) e seus totais. */
    public function storesToday(string $tenantId): array
    {
        $out = [];
        $today = now()->setTimezone('America/Sao_Paulo')->startOfDay()->utc();
        foreach (DB::table('stores')->where('tenant_id', $tenantId)->where('is_active', true)->orderBy('name')->get() as $store) {
            $reg = DB::table('cash_registers')->where('store_id', $store->id)
                ->where(fn ($q) => $q->where('status', 'open')->orWhere('opened_at', '>=', $today))
                ->orderByRaw("status = 'open' desc")->orderByDesc('opened_at')->first();
            $out[] = [
                'store' => (array) $store,
                'summary' => $reg ? $this->summary($reg->id) : null,
                'opened_by' => $reg ? DB::table('profiles')->where('id', $reg->opened_by)->value('full_name') : null,
                'closed_by' => $reg && $reg->closed_by ? DB::table('profiles')->where('id', $reg->closed_by)->value('full_name') : null,
            ];
        }

        return $out;
    }

    /** Totais do caixa: vendas por forma de pagamento e por vendedor, sangrias, suprimentos e dinheiro esperado. */
    public function summary(string $registerId): array
    {
        $reg = DB::table('cash_registers')->where('id', $registerId)->first();
        if (! $reg) {
            throw new InvalidArgumentException('Caixa não encontrado.');
        }
        $orders = DB::table('service_orders')->where('cash_register_id', $registerId)->where('status', '!=', 'cancelled')->get();
        $byMethod = [];
        $bySeller = [];
        $total = 0.0;
        foreach ($orders as $o) {
            $total += (float) $o->total_value;
            foreach ($this->decode($o->payment_details) as $p) {
                $m = (string) ($p['method'] ?? 'other');
                $byMethod[$m] = round(($byMethod[$m] ?? 0) + (float) ($p['amount'] ?? 0), 2);
            }
            $seller = $o->created_by ?: 'sem';
            $bySeller[$seller] ??= ['user_id' => $o->created_by, 'name' => null, 'total' => 0.0, 'count' => 0];
            $bySeller[$seller]['total'] = round($bySeller[$seller]['total'] + (float) $o->total_value, 2);
            $bySeller[$seller]['count']++;
        }
        $names = DB::table('profiles')->whereIn('id', array_filter(array_column($bySeller, 'user_id')))->pluck('full_name', 'id');
        foreach ($bySeller as &$s) {
            $s['name'] = $s['user_id'] ? ($names[$s['user_id']] ?? 'Usuário') : 'Sem vendedor';
        }
        unset($s);
        $mov = DB::table('cash_movements')->where('cash_register_id', $registerId)->get();
        $supplements = round((float) $mov->where('type', 'supplement')->sum('amount'), 2);
        $withdrawals = round((float) $mov->where('type', 'withdrawal')->sum('amount'), 2);
        // Devoluções pagas em dinheiro saem da gaveta como lançamento "refund"
        $refunds = round((float) $mov->where('type', 'refund')->sum('amount'), 2);
        $returns = DB::table('sale_returns')->where('cash_register_id', $registerId)->get();
        $cash = $byMethod['cash'] ?? 0;

        return [
            'register' => (array) $reg,
            'sales_count' => $orders->count(),
            'sales_total' => round($total, 2),
            'by_method' => $byMethod,
            'by_seller' => array_values($bySeller),
            'supplements' => $supplements,
            'withdrawals' => $withdrawals,
            'refunds_cash' => $refunds,
            'returns_count' => $returns->count(),
            'returns_total' => round((float) $returns->sum('total'), 2),
            'movements' => $mov->sortBy('created_at')->values()->map(fn ($m) => (array) $m)->all(),
            'counted_by_method' => $this->decode($reg->counted_by_method ?? null),
            // Só o dinheiro vivo fica na gaveta: cartão, Pix e crediário não entram no esperado.
            'expected_cash' => round((float) $reg->opening_balance + $cash + $supplements - $withdrawals - $refunds, 2),
            // Conferência do cartão pela maquininha: o que o TEF aprovou neste caixa e a diferença
            // em relação ao que foi lançado na venda. Ver docs/pdv/tef.md.
            'tef' => $this->tefSummary($registerId, $byMethod),
        ];
    }

    /**
     * Confere o cartão do caixa com o que a maquininha aprovou. Diferença positiva
     * significa cartão lançado na venda além do que passou na maquininha.
     */
    private function tefSummary(string $registerId, array $byMethod): ?array
    {
        $tef = app(TefManager::class)->registerTotals($registerId);
        $pdvCard = 0.0;
        foreach (self::CARD_METHODS as $m) {
            $pdvCard = round($pdvCard + (float) ($byMethod[$m] ?? 0), 2);
        }
        if ($tef['count'] === 0 && $pdvCard <= 0) {
            return null;
        }

        return $tef + [
            'pdv_card_total' => $pdvCard,
            'difference' => round($pdvCard - $tef['sales'], 2),
        ];
    }

    // ------------------------------------------------------------------ vendas

    /**
     * Grava ou atualiza a venda/OS.
     *
     * @param  array{tenant_id: string, id?: ?string, store_id?: ?string, cash_register_id?: ?string, contact_id?: ?string,
     *               items: list<array{product_id?: ?string, description: string, quantity: float, unit_price: float}>,
     *               payments?: list<array{method: string, amount: float, installments?: int, first_due?: string}>,
     *               discount?: float, status?: string}  $d
     */
    public function saveSale(Viewer $viewer, array $d): array
    {
        $tenantId = (string) $d['tenant_id'];
        $perms = $this->permissions($viewer, $tenantId);
        $existing = ! empty($d['id']) ? DB::table('service_orders')->where('id', $d['id'])->where('tenant_id', $tenantId)->first() : null;
        if (! empty($d['id']) && ! $existing) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        if ($existing && $existing->status === 'cancelled') {
            throw new InvalidArgumentException('Esta venda foi cancelada e não pode ser alterada.');
        }
        if ($existing && DB::table('sale_returns')->where('service_order_id', $existing->id)->exists()) {
            throw new InvalidArgumentException('Esta venda já tem devolução e não pode ser alterada.');
        }
        if (! $existing && ! $perms['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para criar vendas.');
        }
        // Venda feita sem internet chegando de novo (resposta perdida no reenvio): devolve a que já entrou
        $offlineId = ! $existing && ! empty($d['offline_id']) ? mb_substr((string) $d['offline_id'], 0, 40) : null;
        if ($offlineId && ($already = DB::table('service_orders')->where('tenant_id', $tenantId)->where('offline_id', $offlineId)->value('id'))) {
            return $this->sale($already);
        }
        $status = (string) ($d['status'] ?? 'completed');
        if ($status === 'cancelled') {
            throw new InvalidArgumentException('Use o botão Cancelar venda.');
        }

        $priceTable = app(PriceTableService::class)->forContact($tenantId, $d['contact_id'] ?? null);
        $items = $this->items($tenantId, (array) ($d['items'] ?? []), $perms['can_change_price'], $priceTable);
        $subtotal = round(array_sum(array_map(fn ($i) => $i['quantity'] * $i['unit_price'] - $i['discount'], $items)), 2);
        $discount = round(max(0, (float) ($d['discount'] ?? 0)), 2);
        if ($discount > 0 && ! $perms['can_give_discount'] && (! $existing || $discount != (float) $existing->discount_value)) {
            throw new InvalidArgumentException('Você não tem permissão para dar desconto.');
        }
        if (! $perms['can_give_discount'] && array_filter($items, fn ($i) => $i['discount'] > $i['promo_discount'] + 0.001)) {
            $before = $existing ? (float) DB::table('service_order_items')->where('service_order_id', $existing->id)->sum('discount') : 0;
            if (abs($before - array_sum(array_column($items, 'discount'))) > 0.001) {
                throw new InvalidArgumentException('Você não tem permissão para dar desconto.');
            }
        }
        if ($discount > $subtotal) {
            throw new InvalidArgumentException('O desconto é maior que o total da venda.');
        }
        $approval = $this->discountLimit($perms, $items, $discount, $existing, $viewer, $tenantId, $d['discount_approval_id'] ?? null);
        $total = round($subtotal - $discount, 2);
        $payments = $this->payments((array) ($d['payments'] ?? []), $tenantId, $perms, $existing->id ?? null);
        // OS em andamento pode ficar sem pagamento; venda concluída/entregue precisa estar coberta
        $closing = in_array($status, ['completed', 'delivered'], true);
        if (! in_array($status, self::STATUSES, true)) {
            throw new InvalidArgumentException('Status inválido.');
        }
        if ($closing && $items && ! $payments && $total > 0) {
            throw new InvalidArgumentException('Escolha uma forma de pagamento antes de concluir.');
        }
        $paid = round(array_sum(array_column($payments, 'amount')), 2);
        if (($closing || $payments) && $paid + 0.009 < $total && $items) {
            throw new InvalidArgumentException('Os pagamentos ('.number_format($paid, 2, ',', '.').') não cobrem o total ('.number_format($total, 2, ',', '.').').');
        }
        if ($existing && ! $perms['can_change_payment'] && json_encode($payments) !== json_encode($this->payments($this->decode($existing->payment_details), $tenantId))) {
            throw new InvalidArgumentException('Você não tem permissão para alterar a forma de pagamento.');
        }
        // Troco: o excedente só pode vir do dinheiro
        $change = round(max(0, $paid - $total), 2);
        if ($change > 0) {
            $cashIdx = array_search('cash', array_column($payments, 'method'), true);
            if ($cashIdx === false || $payments[$cashIdx]['amount'] < $change) {
                throw new InvalidArgumentException('O valor pago passou do total; só o dinheiro pode ter troco.');
            }
            $payments[$cashIdx]['amount'] = round($payments[$cashIdx]['amount'] - $change, 2);
            $payments[$cashIdx]['received'] = round($payments[$cashIdx]['amount'] + $change, 2);
            $payments[$cashIdx]['change'] = $change;
        }
        $onAccount = round(array_sum(array_map(fn ($p) => in_array($p['method'], self::ON_ACCOUNT, true) ? $p['amount'] : 0, $payments)), 2);
        $paymentStatus = ! $payments && $total > 0 ? 'pending' : ($total <= 0 || $onAccount <= 0 ? 'paid' : ($onAccount < $total ? 'partially_paid' : 'pending'));

        // O pagamento entra no caixa aberto agora (OS aberta em outro dia é paga no caixa de hoje)
        $hadPayments = $existing && $this->decode($existing->payment_details);
        $registerId = $existing && ($hadPayments || ! $payments) ? ($existing->cash_register_id ?: ($d['cash_register_id'] ?? null)) : ($d['cash_register_id'] ?? ($existing->cash_register_id ?? null));
        if ($registerId && $registerId !== ($existing->cash_register_id ?? null)) {
            $this->openRegisterRow((string) $registerId);
        }
        if (! empty($d['assigned_to']) && ! DB::table('profiles')->where('id', $d['assigned_to'])->where('tenant_id', $tenantId)->exists()
            && ! DB::table('user_roles')->where('user_id', $d['assigned_to'])->where('tenant_id', $tenantId)->exists()) {
            throw new InvalidArgumentException('Técnico não encontrado nesta empresa.');
        }
        if (! empty($d['contact_id']) && ! DB::table('contacts')->where('id', $d['contact_id'])->where('tenant_id', $tenantId)->exists()) {
            throw new InvalidArgumentException('Cliente não encontrado.');
        }
        if ($onAccount > 0 && empty($d['contact_id'])) {
            throw new InvalidArgumentException('Para vender no carnê, boleto ou crédito da loja, escolha o cliente.');
        }
        if ($onAccount > 0) {
            $this->creditLimit($tenantId, (string) $d['contact_id'], $onAccount, $existing->id ?? null);
        }
        $creditUsed = round(array_sum(array_map(fn ($p) => $p['method'] === 'store_credit' ? $p['amount'] : 0, $payments)), 2);
        if ($creditUsed > 0) {
            if (empty($d['contact_id'])) {
                throw new InvalidArgumentException('Para usar o crédito de devolução, escolha o cliente.');
            }
            $available = $this->creditBalance($tenantId, (string) $d['contact_id'], $existing->id ?? null);
            if ($creditUsed > $available + 0.001) {
                throw new InvalidArgumentException('O cliente tem só R$ '.number_format($available, 2, ',', '.').' de crédito na loja.');
            }
        }

        $cashback = 0.0;
        $id = DB::transaction(function () use ($viewer, $d, $tenantId, $existing, $items, $total, $discount, $payments, $paymentStatus, $registerId, $status, $closing, $creditUsed, $offlineId, $approval, &$cashback) {
            // Aprovação do gerente vale uma vez só (duas abas com a mesma aprovação: só uma passa)
            if ($approval && ! DB::table('pdv_discount_approvals')->where('id', $approval)->where('status', 'approved')->update(['status' => 'used', 'updated_at' => now()])) {
                throw new InvalidArgumentException('Esta aprovação de desconto já foi usada. Peça outra ao gerente.');
            }
            // Orçamento aberto em dois caixas: só a primeira venda converte, a segunda é recusada
            if (! empty($d['quote_id']) && ! $existing && ! app(QuoteService::class)->claim($tenantId, (string) $d['quote_id'], $items, $discount)) {
                throw new InvalidArgumentException('Este orçamento já virou venda, foi cancelado ou tem versão mais nova.');
            }
            // Acerto do consignado: tudo volta ao estoque e esta venda baixa só o vendido
            if (! empty($d['consignment_id']) && ! $existing && ! app(ConsignmentService::class)->claim($tenantId, (string) $d['consignment_id'], $items, $viewer, $d['contact_id'] ?? null, $d['store_id'] ?? null)) {
                throw new InvalidArgumentException('Este consignado já foi acertado ou encerrado.');
            }
            $now = $this->now();
            $fields = [
                'title' => mb_substr((string) ($d['title'] ?? '') ?: 'Venda', 0, 255),
                'description' => $d['description'] ?? null,
                'status' => $status,
                'priority' => $d['priority'] ?? 'medium',
                'due_date' => $d['due_date'] ?? null,
                'notes' => $d['notes'] ?? null,
                'equipment' => $d['equipment'] ?? null,
                'defect_reported' => $d['defect_reported'] ?? null,
                'checklist' => json_encode(array_values((array) ($d['checklist'] ?? []))),
                'contact_id' => $d['contact_id'] ?? null,
                'total_value' => $total,
                'discount_value' => $discount,
                'payment_status' => $paymentStatus,
                'payment_details' => json_encode($payments, JSON_UNESCAPED_UNICODE),
                'payment_method' => count($payments) === 1 ? $payments[0]['method'] : (count($payments) > 1 ? 'split' : null),
                'installments' => count($payments) === 1 ? ($payments[0]['installments'] ?? 1) : 1,
                'store_id' => $d['store_id'] ?? ($existing->store_id ?? null),
                'cash_register_id' => $registerId,
                'assigned_to' => $d['assigned_to'] ?? ($existing->assigned_to ?? null),
                'updated_at' => $now,
            ];
            // Histórico de status da OS
            $meta = $existing ? $this->decode($existing->metadata) : [];
            if (! $existing || $existing->status !== $status) {
                $meta['status_history'][] = ['status' => $status, 'at' => now()->utc()->toIso8601String(), 'by' => $viewer->id];
                $fields['metadata'] = json_encode($meta, JSON_UNESCAPED_UNICODE);
            }
            if (in_array($status, ['completed', 'delivered'], true) && (! $existing || ! $existing->completed_at)) {
                $fields['completed_at'] = $now;
            }
            if ($existing) {
                $id = $existing->id;
                $this->restock($existing, $viewer, 'Venda alterada');
                DB::table('service_order_items')->where('service_order_id', $id)->delete();
                DB::table('service_orders')->where('id', $id)->update($fields);
            } else {
                $id = Schema::newId();
                $number = (int) DB::table('service_orders')->where('tenant_id', $tenantId)->lockForUpdate()->max('order_number') + 1;
                // Título provisório da tela ("Venda #123456") vira o número oficial da venda
                if (preg_match('/^Venda #\d+$/', $fields['title'])) {
                    $fields['title'] = 'Venda '.$number;
                }
                DB::table('service_orders')->insert($fields + [
                    'id' => $id, 'tenant_id' => $tenantId, 'order_number' => $number, 'created_by' => $viewer->id, 'created_at' => $now, 'offline_id' => $offlineId,
                ]);
            }
            foreach ($items as $i) {
                DB::table('service_order_items')->insert([
                    'id' => Schema::newId(), 'service_order_id' => $id, 'product_id' => $i['product_id'],
                    'description' => $i['description'], 'quantity' => $i['quantity'], 'unit_price' => $i['unit_price'],
                    'discount' => $i['discount'], 'total' => round($i['quantity'] * $i['unit_price'] - $i['discount'], 2),
                    'created_at' => $now, 'updated_at' => $now,
                ]);
                if ($i['product_id'] && $i['track_stock']) {
                    $this->moveStock($tenantId, $i['product_id'], -$i['quantity'], 'sale', $viewer, $id, $d['store_id'] ?? null);
                }
            }
            $this->receivables($tenantId, $id, $d['contact_id'] ?? null, $payments);
            // Reservas do cliente que entraram nesta venda deixam de segurar o estoque
            app(ReservationService::class)->convert($tenantId, (array) ($d['reservation_ids'] ?? []), $id);
            // Crédito da loja usado na venda: refeito a cada gravação
            DB::table('customer_credits')->where('service_order_id', $id)->whereNull('sale_return_id')->delete();
            foreach ($payments as $p) {
                if ($p['method'] === 'store_credit' && ! empty($d['contact_id'])) {
                    DB::table('customer_credits')->insert([
                        'id' => Schema::newId(), 'tenant_id' => $tenantId, 'contact_id' => $d['contact_id'], 'amount' => -$p['amount'],
                        'service_order_id' => $id, 'description' => 'Usado na venda', 'created_by' => $viewer->id, 'created_at' => $now,
                    ]);
                }
            }

            if ($closing) {
                $cashback = app(LoyaltyService::class)->grant($tenantId, $id, $d['contact_id'] ?? null, $total, $creditUsed, $viewer->id);
            }

            // Amarra as transações da maquininha à venda e ao caixa
            $tefIds = array_values(array_filter(array_column($payments, 'tef_transaction_id')));
            if ($tefIds) {
                DB::table('tef_transactions')->whereIn('id', $tefIds)->where('tenant_id', $tenantId)
                    ->update(['service_order_id' => $id, 'cash_register_id' => $registerId, 'updated_at' => $now]);
            }

            return $id;
        });
        if ($approval) {
            DB::table('pdv_discount_approvals')->where('id', $approval)->update(['used_order_id' => $id]);
        }
        // Pré-venda recebida por este caixa: sai da lista quando a venda é gravada
        if (! empty($d['presale_id'])) {
            DB::table('pdv_presales')->where('id', $d['presale_id'])->where('tenant_id', $tenantId)->where('status', 'taken')
                ->where('taken_by', $viewer->id)->update(['status' => 'done', 'updated_at' => now()]);
        }
        if (! empty($d['quote_id']) && ! $existing) {
            app(QuoteService::class)->link($tenantId, (string) $d['quote_id'], $id);
        }
        if (! empty($d['consignment_id']) && ! $existing) {
            app(ConsignmentService::class)->link($tenantId, (string) $d['consignment_id'], $id, $total);
        }

        $sale = $this->sale($id);
        $sale['cashback'] = $cashback;
        if ($closing && (! $existing || ! in_array($existing->status, ['completed', 'delivered'], true))) {
            EventBus::emit($tenantId, 'sale.completed', $sale);
            if ($cashback > 0 && app(LoyaltyService::class)->settings($tenantId)['cashback_notify']) {
                $sale['cashback_notified'] = $this->notifyCashback($sale, $cashback);
            }
        }
        if ($existing && $existing->status !== $status) {
            // Situação configurada para avisar sozinha (Ajustes do PDV) ou aviso marcado na hora
            $action = (array) (app(LoyaltyService::class)->settings($tenantId)['status_actions']->{$status} ?? []);
            if (! empty($d['notify_customer']) || ! empty($action['auto'])) {
                $sale['notified'] = $this->notifyStatus($sale, (string) ($action['message'] ?? ''));
            }
            EventBus::emit($tenantId, 'order.status_changed', ['from' => $existing->status, 'to' => $status, 'order' => $sale]);
        }

        return $sale;
    }

    public const STATUSES = ['open', 'in_progress', 'awaiting_parts', 'completed', 'delivered'];

    private const STATUS_TEXT = [
        'open' => 'foi aberta',
        'in_progress' => 'está em andamento',
        'awaiting_parts' => 'está aguardando peças',
        'completed' => 'está pronta',
        'delivered' => 'foi entregue',
    ];

    private const STATUS_LABEL = ['open' => 'Aberta', 'in_progress' => 'Em andamento', 'awaiting_parts' => 'Aguardando peças', 'completed' => 'Pronta', 'delivered' => 'Entregue'];

    /** Avisa o cliente pela conversa mais recente (ou primeiro canal ativo) que o status da OS mudou. */
    public function notifyStatus(array $order, string $template = ''): bool
    {
        if (empty($order['contact_id'])) {
            return false;
        }
        if ($template !== '') {
            return $this->sendToCustomer($order, strtr($template, [
                '{nome}' => '{first}', '{numero}' => (string) $order['order_number'], '{equipamento}' => (string) ($order['equipment'] ?? ''),
                '{valor}' => 'R$ '.number_format((float) $order['total_value'], 2, ',', '.'), '{situacao}' => self::STATUS_LABEL[$order['status']] ?? $order['status'],
            ]));
        }
        $text = "Olá, {first}! Sua ordem de serviço nº {$order['order_number']}".($order['equipment'] ? " ({$order['equipment']})" : '').' '.(self::STATUS_TEXT[$order['status']] ?? 'foi atualizada').'.';
        if ($order['status'] === 'completed' && (float) $order['total_value'] > 0) {
            $text .= ' Valor: R$ '.number_format((float) $order['total_value'], 2, ',', '.').'.';
        }

        return $this->sendToCustomer($order, $text);
    }

    private const METHOD_TEXT = [
        'pix_gateway' => 'Pix', 'pix_manual' => 'Pix', 'credit_card' => 'Cartão de crédito', 'debit_card' => 'Cartão de débito', 'cash' => 'Dinheiro',
        'carne' => 'Carnê', 'boleto' => 'Boleto', 'transfer' => 'Transferência', 'credit_installments' => 'Crédito parcelado',
        'internal_credit' => 'Crédito interno', 'store_credit' => 'Crédito na loja',
    ];

    /** Nome da forma de pagamento para relatórios e mensagens. */
    public static function methodLabel(string $method): string
    {
        return self::METHOD_TEXT[$method] ?? ($method === 'other' ? 'Outro' : ucfirst(str_replace('_', ' ', $method)));
    }

    /** Comprovante da venda (não fiscal) enviado ao cliente pelo WhatsApp da empresa, com o link da nota quando houver. */
    public function sendReceipt(string $id): bool
    {
        $sale = $this->sale($id);
        if (empty($sale['contact_id'])) {
            throw new InvalidArgumentException('Escolha o cliente da venda para enviar o comprovante.');
        }
        $brl = fn ($v) => 'R$ '.number_format((float) $v, 2, ',', '.');
        $company = (string) DB::table('tenants')->where('id', $sale['tenant_id'])->value('name');
        $lines = ['Olá, {first}! Segue o comprovante da sua compra'.($company ? " na {$company}" : '').'.', '', '*Venda nº '.$sale['order_number'].'*'];
        foreach ($sale['items'] as $i) {
            $qty = rtrim(rtrim(number_format((float) $i['quantity'], 3, ',', ''), '0'), ',');
            $lines[] = "{$qty} x {$i['description']}: ".$brl($i['total']);
        }
        if ((float) $sale['discount_value'] > 0) {
            $lines[] = 'Desconto: '.$brl($sale['discount_value']);
        }
        $lines[] = '*Total: '.$brl($sale['total_value']).'*';
        foreach ($sale['payment_details'] as $p) {
            $lines[] = (self::METHOD_TEXT[$p['method'] ?? ''] ?? 'Pagamento').(($p['installments'] ?? 1) > 1 ? " ({$p['installments']}x)" : '').': '.$brl($p['amount'] ?? 0)
                .(! empty($p['change']) ? ' (troco '.$brl($p['change']).')' : '');
        }
        foreach ($sale['receivables'] as $r) {
            $lines[] = "Parcela {$r['installment_number']}/{$r['total_installments']}: ".$brl($r['amount']).' vence em '.Carbon::parse($r['due_date'])->format('d/m/Y');
        }
        $fiscalUrl = ($sale['fiscal_data']['status'] ?? '') === 'autorizado' ? ($sale['fiscal_data']['danfe_url'] ?? $sale['fiscal_data']['qrcode_url'] ?? null) : null;
        if ($fiscalUrl) {
            $lines[] = '';
            $lines[] = 'Nota fiscal: '.$fiscalUrl;
        }
        $credit = $this->creditBalance((string) $sale['tenant_id'], (string) $sale['contact_id']);
        if ($credit > 0) {
            $lines[] = '';
            $lines[] = 'Seu crédito na loja: '.$brl($credit);
        }
        $lines[] = '';
        $lines[] = 'Obrigado pela preferência!';
        if (! $this->sendToCustomer($sale, implode("\n", $lines))) {
            throw new InvalidArgumentException('Não foi possível enviar: o cliente precisa de telefone e a empresa de um canal de WhatsApp ativo.');
        }

        return true;
    }

    /** Avisa o cliente do cashback ganho e do saldo de crédito na loja. */
    public function notifyCashback(array $order, float $amount): bool
    {
        $balance = $this->creditBalance((string) $order['tenant_id'], (string) $order['contact_id']);

        return $this->sendToCustomer($order, 'Olá, {first}! Você ganhou R$ '.number_format($amount, 2, ',', '.').' de cashback na compra nº '.$order['order_number']
            .'. Seu saldo para a próxima compra é R$ '.number_format($balance, 2, ',', '.').'.');
    }

    /** Envia um texto ao cliente da venda pela conversa mais recente (ou primeiro canal ativo). {first} = primeiro nome. */
    private function sendToCustomer(array $order, string $text): bool
    {
        return ! empty($order['contact_id']) && $this->notifyContact((string) $order['tenant_id'], (string) $order['contact_id'], $text);
    }

    /**
     * Mensagem ao cliente por qualquer canal conectado (Evolution Go, API BOB, WhatsApp oficial, Z-API, Twilio, Telegram...).
     * $channelId: canal preferido (ex.: o escolhido no delivery); se estiver inativo ou vazio, usa o da última conversa do cliente.
     */
    public function notifyContact(string $tenantId, string $contactId, string $text, ?string $channelId = null): bool
    {
        $contact = Store::system()->find('contacts', $contactId);
        if (! $contact || ($contact['tenant_id'] ?? null) !== $tenantId) {
            return false;
        }
        $order = ['tenant_id' => $tenantId, 'contact_id' => $contactId];
        $channelId = ($channelId && DB::table('channels')->where('id', $channelId)->where('tenant_id', $tenantId)->where('status', 'active')->exists() ? $channelId : null)
            ?: DB::table('tickets')->where('contact_id', $order['contact_id'])->whereNotNull('channel_id')->orderByDesc('updated_at')->value('channel_id')
            ?: DB::table('channels')->where('tenant_id', $order['tenant_id'])->where('status', 'active')->whereIn('type', ['evolution_go', 'whatsapp_bob', 'waba', 'whatsapp', 'zapi', 'twilio', 'telegram'])->value('id');
        $channel = $channelId ? Store::system()->find('channels', $channelId) : null;
        if (! $contact || ! $channel) {
            return false;
        }
        $text = str_replace('{first}', explode(' ', trim((string) $contact['name']))[0] ?: 'cliente', $text);
        try {
            app(OutboundService::class)->send($channel, $contact, $text);

            return true;
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    public function cancelSale(Viewer $viewer, string $id, string $reason): array
    {
        $order = DB::table('service_orders')->where('id', $id)->first();
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        $this->need($viewer, $order->tenant_id, 'can_cancel_sale', 'Você não tem permissão para cancelar vendas.');
        if ($order->status === 'cancelled') {
            throw new InvalidArgumentException('Esta venda já está cancelada.');
        }
        if (DB::table('accounts_receivable')->where('service_order_id', $id)->where('status', 'paid')->exists()) {
            throw new InvalidArgumentException('Há parcelas já pagas desta venda. Estorne-as em Contas a Receber antes de cancelar.');
        }
        if (DB::table('sale_returns')->where('service_order_id', $id)->exists()) {
            throw new InvalidArgumentException('Esta venda já tem devolução. Para desfazer o restante, faça outra devolução.');
        }
        DB::transaction(function () use ($order, $viewer, $reason) {
            $this->restock($order, $viewer, 'Venda cancelada');
            // O crédito da loja usado nesta venda volta para o cliente
            DB::table('customer_credits')->where('service_order_id', $order->id)->whereNull('sale_return_id')->delete();
            DB::table('accounts_receivable')->where('service_order_id', $order->id)->where('status', '!=', 'paid')->update(['status' => 'cancelled', 'updated_at' => $this->now()]);
            DB::table('service_orders')->where('id', $order->id)->update([
                'status' => 'cancelled', 'cancelled_at' => $this->now(), 'cancel_reason' => $reason ?: null, 'updated_at' => $this->now(),
                // Venda cancelada sai da fila de separação.
                'picking_status' => DB::raw("CASE WHEN picking_status IN ('pending','picking') THEN NULL ELSE picking_status END"),
            ]);
        });

        return $this->sale($id);
    }

    /**
     * Devolução (ou troca) de itens de uma venda concluída, total ou parcial.
     * O estoque volta e o valor é devolvido como crédito do cliente na loja ou em dinheiro do caixa aberto.
     * Para uma troca, gere o crédito e use-o na venda nova (forma de pagamento "Crédito de devolução").
     *
     * @param  list<array{item_id: string, quantity: float}>  $lines
     */
    public function returnSale(Viewer $viewer, string $orderId, array $lines, string $refund, ?string $reason, ?string $registerId): array
    {
        $order = DB::table('service_orders')->where('id', $orderId)->first();
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }
        $this->need($viewer, $order->tenant_id, 'can_cancel_sale', 'Você não tem permissão para fazer devoluções.');
        if (! in_array($order->status, ['completed', 'delivered'], true)) {
            throw new InvalidArgumentException('Só vendas concluídas podem ter devolução.');
        }
        if (! in_array($refund, self::REFUNDS, true)) {
            throw new InvalidArgumentException('Escolha como devolver o valor: crédito na loja ou dinheiro.');
        }
        if ($refund === 'store_credit' && ! $order->contact_id) {
            throw new InvalidArgumentException('Para gerar crédito na loja, a venda precisa ter um cliente. Use a devolução em dinheiro.');
        }
        if ($refund === 'cash' && ! $registerId) {
            throw new InvalidArgumentException('Abra o caixa para devolver em dinheiro.');
        }
        $tefSale = $refund === 'card' ? $this->refundableTransaction((string) $order->tenant_id, (string) $order->id) : null;
        if ($registerId && $this->openRegisterRow($registerId)->tenant_id !== $order->tenant_id) {
            throw new InvalidArgumentException('Caixa não encontrado.');
        }

        // Soma as linhas repetidas do mesmo item antes de validar o saldo
        $wanted = [];
        foreach ($lines as $l) {
            $itemId = (string) ($l['item_id'] ?? '');
            $qty = round((float) ($l['quantity'] ?? 0), 3);
            if ($itemId !== '' && $qty > 0) {
                $wanted[$itemId] = round(($wanted[$itemId] ?? 0) + $qty, 3);
            }
        }
        $id = Schema::newId();

        // Tudo dentro da transação, com a venda travada: duas devoluções ao mesmo tempo não passam do que foi vendido
        $total = DB::transaction(function () use ($id, $order, $wanted, $refund, $reason, $registerId, $viewer) {
            DB::table('service_orders')->where('id', $order->id)->lockForUpdate()->first();
            $items = DB::table('service_order_items')->where('service_order_id', $order->id)->get()->keyBy('id');
            $returned = [];
            foreach (DB::table('sale_returns')->where('service_order_id', $order->id)->pluck('items') as $json) {
                foreach ($this->decode($json) as $r) {
                    $returned[$r['item_id']] = ($returned[$r['item_id']] ?? 0) + (float) $r['quantity'];
                }
            }
            // Valor de cada item já com o desconto do item e a parte proporcional do desconto da venda
            $itemsTotal = (float) $items->sum(fn ($i) => (float) $i->quantity * (float) $i->unit_price - (float) ($i->discount ?? 0));
            $factor = $itemsTotal > 0 ? (float) $order->total_value / $itemsTotal : 0;
            $out = [];
            $total = 0.0;
            foreach ($wanted as $itemId => $qty) {
                $item = $items[$itemId] ?? null;
                if (! $item) {
                    continue;
                }
                $left = round((float) $item->quantity - ($returned[$item->id] ?? 0), 3);
                if ($qty > $left + 0.0001) {
                    throw new InvalidArgumentException('"'.$item->description.'": só restam '.rtrim(rtrim(number_format(max(0, $left), 3, ',', ''), '0'), ',').' para devolver.');
                }
                $returned[$item->id] = ($returned[$item->id] ?? 0) + $qty;
                $unit = ((float) $item->quantity * (float) $item->unit_price - (float) ($item->discount ?? 0)) / max(0.001, (float) $item->quantity);
                $value = round($qty * $unit * $factor, 2);
                $total += $value;
                $out[] = ['item_id' => $item->id, 'product_id' => $item->product_id, 'description' => $item->description, 'quantity' => $qty, 'value' => $value];
            }
            if (! $out) {
                throw new InvalidArgumentException('Escolha os itens e as quantidades a devolver.');
            }
            $total = round($total, 2);

            $now = $this->now();
            DB::table('sale_returns')->insert([
                'id' => $id, 'tenant_id' => $order->tenant_id, 'service_order_id' => $order->id,
                'cash_register_id' => $registerId, 'contact_id' => $order->contact_id,
                'items' => json_encode($out, JSON_UNESCAPED_UNICODE), 'total' => $total, 'refund_method' => $refund,
                'reason' => $reason ?: null, 'created_by' => $viewer->id, 'created_at' => $now,
            ]);
            foreach ($out as $r) {
                if ($r['product_id'] && $this->wasMoved($order->id, $r['product_id'])) {
                    $this->moveStock($order->tenant_id, $r['product_id'], $r['quantity'], 'return', $viewer, $order->id, $order->store_id, 'Devolução da venda Nº '.$order->order_number);
                }
            }
            if ($refund === 'store_credit') {
                DB::table('customer_credits')->insert([
                    'id' => Schema::newId(), 'tenant_id' => $order->tenant_id, 'contact_id' => $order->contact_id, 'amount' => $total,
                    'service_order_id' => $order->id, 'sale_return_id' => $id, 'description' => 'Devolução da venda Nº '.$order->order_number,
                    'created_by' => $viewer->id, 'created_at' => $now,
                ]);
            } elseif ($refund === 'cash') {
                DB::table('cash_movements')->insert([
                    'id' => Schema::newId(), 'cash_register_id' => $registerId, 'type' => 'refund', 'amount' => $total,
                    'reason' => 'Devolução da venda Nº '.$order->order_number, 'created_by' => $viewer->id, 'created_at' => $now,
                ]);
            }
            app(LoyaltyService::class)->reverse($order, $id, $total, $viewer->id);

            return $total;
        });
        $out = $this->decode(DB::table('sale_returns')->where('id', $id)->value('items'));

        // Estorno no cartão: a devolução já está registrada, então a falha do provedor
        // não desfaz nada; ela volta como aviso para o operador estornar no portal.
        $refundError = null;
        $refundTransaction = null;
        if ($refund === 'card' && $tefSale) {
            try {
                $refundTransaction = app(TefManager::class)->refund($viewer, (string) $order->tenant_id, (string) $tefSale->id, $total, 'Devolução da venda Nº '.$order->order_number);
            } catch (TefException $e) {
                $refundError = $e->getMessage();
                DB::table('sale_returns')->where('id', $id)->update(['reason' => mb_substr(trim(($reason ? $reason.' — ' : '').'Estorno não concluído: '.$refundError), 0, 1000)]);
            }
        }

        $fiscal = $this->decode($order->fiscal_data);
        $sale = $this->sale($order->id);
        EventBus::emit($order->tenant_id, 'sale.returned', ['return_id' => $id, 'total' => $total, 'refund_method' => $refund, 'sale' => $sale]);

        return [
            'return' => ['items' => $out] + (array) DB::table('sale_returns')->find($id),
            'sale' => $sale,
            'credit_balance' => $order->contact_id ? $this->creditBalance($order->tenant_id, $order->contact_id) : 0,
            'tef_refund' => $refundTransaction,
            'refund_error' => $refundError,
            // NFC-e autorizada: a devolução precisa de nota de devolução (NF-e) emitida pelo contador/emissor.
            'needs_return_invoice' => ($fiscal['status'] ?? null) === 'autorizado',
        ];
    }

    /** A transação da maquininha desta venda que ainda pode ser estornada. */
    private function refundableTransaction(string $tenantId, string $orderId): object
    {
        $rows = DB::table('tef_transactions')->where('tenant_id', $tenantId)->where('service_order_id', $orderId)
            ->where('kind', 'sale')->where('status', 'approved')->orderByDesc('amount')->get();
        if ($rows->isEmpty()) {
            throw new InvalidArgumentException('Esta venda não tem pagamento na maquininha para estornar. Use crédito na loja ou dinheiro.');
        }
        foreach ($rows as $tx) {
            $done = (float) DB::table('tef_transactions')->where('parent_id', $tx->id)->where('kind', 'refund')->where('status', 'approved')->sum('amount');
            if ($done + 0.009 < (float) $tx->amount) {
                return $tx;
            }
        }
        throw new InvalidArgumentException('O pagamento na maquininha já foi estornado por inteiro.');
    }

    /**
     * Pedido de aprovação de desconto acima do limite: calcula o desconto como a gravação da venda calcularia
     * e manda para o CounterService registrar e avisar os gerentes.
     */
    public function discountRequest(Viewer $viewer, string $tenantId, array $rawItems, float $discount, ?string $contactId = null): array
    {
        $perms = $this->permissions($viewer, $tenantId);
        if (! $perms['can_give_discount']) {
            throw new InvalidArgumentException('Você não tem permissão para dar desconto.');
        }
        $table = app(PriceTableService::class)->forContact($tenantId, $contactId);
        [$gross, $given] = $this->givenDiscount($this->items($tenantId, $rawItems, $perms['can_change_price'], $table), round(max(0, $discount), 2));
        if ($given <= 0.001 || $gross <= 0) {
            throw new InvalidArgumentException('Esta venda não tem desconto para aprovar.');
        }

        return [$gross, $given];
    }

    /** Valor cheio (sem promoção) e desconto dado pelo operador (itens + venda, sem a parte da promoção). */
    private function givenDiscount(array $items, float $discount): array
    {
        return [
            round(array_sum(array_map(fn ($i) => $i['quantity'] * $i['unit_price'] - $i['promo_discount'], $items)), 2),
            round($discount + array_sum(array_map(fn ($i) => max(0, $i['discount'] - $i['promo_discount']), $items)), 2),
        ];
    }

    /**
     * Limite de desconto do operador: desconto dele até max_discount_percent do valor. Acima disso, só com a
     * aprovação do gerente (pdv_discount_approvals), que é devolvida para ser gasta na gravação da venda.
     */
    private function discountLimit(array $perms, array $items, float $discount, ?object $existing, Viewer $viewer, string $tenantId, mixed $approvalId): ?string
    {
        $max = $perms['max_discount_percent'] ?? null;
        if ($max === null) {
            return null;
        }
        [$gross, $given] = $this->givenDiscount($items, $discount);
        if ($given <= 0.001 || $gross <= 0) {
            return null;
        }
        // Venda já gravada sem mudar o desconto (ex.: dado pelo gerente) passa
        if ($existing) {
            $before = (float) $existing->discount_value + (float) DB::table('service_order_items')->where('service_order_id', $existing->id)->sum('discount');
            if (abs($before - ($discount + array_sum(array_column($items, 'discount')))) < 0.001) {
                return null;
            }
        }
        if ($given / $gross * 100 > $max + 0.001) {
            if (is_string($approvalId) && $approvalId !== '') {
                $a = DB::table('pdv_discount_approvals')->where('id', $approvalId)->where('tenant_id', $tenantId)->where('requested_by', $viewer->id)->first();
                if ($a && $a->status === 'approved' && Carbon::parse($a->expires_at)->isFuture() && $given <= (float) $a->amount + 0.01) {
                    return (string) $a->id;
                }
                throw new InvalidArgumentException('A aprovação do gerente não vale para este desconto (vencida, já usada ou menor que o desconto). Peça de novo.');
            }
            throw new InvalidArgumentException('Seu limite de desconto é '.rtrim(rtrim(number_format($max, 2, ',', ''), '0'), ',').'% da venda (até R$ '
                .number_format(floor($gross * $max) / 100, 2, ',', '.').'). Peça a aprovação do gerente.');
        }

        return null;
    }

    /** Limite de crédito do cliente (contacts.credit_limit): parcelas em aberto + esta venda a prazo. */
    private function creditLimit(string $tenantId, string $contactId, float $onAccount, ?string $ignoreOrderId): void
    {
        $limit = DB::table('contacts')->where('id', $contactId)->value('credit_limit');
        if ($limit === null) {
            return;
        }
        $open = $this->openReceivables($tenantId, $contactId, $ignoreOrderId);
        if ($open + $onAccount > (float) $limit + 0.001) {
            throw new InvalidArgumentException('Limite de crédito do cliente: R$ '.number_format((float) $limit, 2, ',', '.')
                .'. Em aberto: R$ '.number_format($open, 2, ',', '.').'. Disponível: R$ '.number_format(max(0, (float) $limit - $open), 2, ',', '.').'.');
        }
    }

    private function openReceivables(string $tenantId, string $contactId, ?string $ignoreOrderId = null): float
    {
        return round((float) DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('contact_id', $contactId)
            ->whereIn('status', ['pending', 'overdue'])
            ->when($ignoreOrderId, fn ($q) => $q->where(fn ($w) => $w->whereNull('service_order_id')->orWhere('service_order_id', '!=', $ignoreOrderId)))
            ->sum('amount'), 2);
    }

    /** Situação do cliente no caixa: limite, quanto deve, parcelas vencidas e crédito na loja. */
    public function customerStatus(string $tenantId, string $contactId): array
    {
        $limit = DB::table('contacts')->where('id', $contactId)->value('credit_limit');
        $open = $this->openReceivables($tenantId, $contactId);
        $overdue = DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('contact_id', $contactId)
            ->whereIn('status', ['pending', 'overdue'])->where('due_date', '<', now()->toDateString());

        return [
            'credit_limit' => $limit === null ? null : (float) $limit,
            'open' => $open,
            'available' => $limit === null ? null : round(max(0, (float) $limit - $open), 2),
            'overdue' => round((float) (clone $overdue)->sum('amount'), 2),
            'overdue_count' => (clone $overdue)->count(),
            'store_credit' => $this->creditBalance($tenantId, $contactId),
        ];
    }

    /** Saldo de crédito do cliente na loja (devoluções menos o que já usou). */
    public function creditBalance(string $tenantId, string $contactId, ?string $ignoreOrderId = null): float
    {
        $q = DB::table('customer_credits')->where('tenant_id', $tenantId)->where('contact_id', $contactId);
        if ($ignoreOrderId) {
            $q->where(fn ($w) => $w->where('service_order_id', '!=', $ignoreOrderId)->orWhereNull('service_order_id')->orWhereNotNull('sale_return_id'));
        }

        return round((float) $q->sum('amount'), 2);
    }

    /** Última venda concluída do caixa, para reimprimir o comprovante. */
    public function lastSale(string $registerId): ?array
    {
        $id = DB::table('service_orders')->where('cash_register_id', $registerId)->where('status', '!=', 'cancelled')
            ->orderByDesc('created_at')->orderByDesc('order_number')->value('id');

        return $id ? $this->sale($id) : null;
    }

    /** Entrada, saída ou ajuste de estoque feito pela tela de Produtos. */
    public function adjustStock(Viewer $viewer, string $productId, string $type, float $quantity, ?string $reason, ?string $storeId = null, ?array $batch = null): array
    {
        $p = DB::table('products')->where('id', $productId)->first();
        if (! $p || ! $viewer->canAccessTenant($p->tenant_id)) {
            throw new InvalidArgumentException('Produto não encontrado.');
        }
        $this->ownStock($p);
        if ($storeId) {
            $this->store($p->tenant_id, $storeId);
        }
        // Acerto por loja compara com o saldo daquela loja; sem loja, com o total do produto
        $base = $storeId ? (float) DB::table('store_inventory')->where('store_id', $storeId)->where('product_id', $productId)->value('quantity') : (float) $p->stock_quantity;
        $delta = match ($type) {
            'entry' => abs($quantity),
            'exit' => -abs($quantity),
            'adjust' => $quantity - $base,
            default => throw new InvalidArgumentException('Tipo inválido.'),
        };
        DB::transaction(fn () => $this->moveStock($p->tenant_id, $p->id, $delta, $type, $viewer, null, $storeId, $reason, null, $batch));

        return (array) DB::table('products')->find($productId);
    }

    /** Transfere estoque entre lojas: o total do produto não muda. */
    public function transferStock(Viewer $viewer, string $productId, string $from, string $to, float $quantity): void
    {
        $p = DB::table('products')->where('id', $productId)->first();
        if (! $p || ! $viewer->canAccessTenant($p->tenant_id)) {
            throw new InvalidArgumentException('Produto não encontrado.');
        }
        $this->ownStock($p);
        if ($from === $to || $quantity <= 0) {
            throw new InvalidArgumentException('Escolha lojas diferentes e uma quantidade maior que zero.');
        }
        $this->store($p->tenant_id, $from);
        $this->store($p->tenant_id, $to);
        DB::transaction(function () use ($p, $from, $to, $quantity, $viewer) {
            $have = (float) DB::table('store_inventory')->where('store_id', $from)->where('product_id', $p->id)->lockForUpdate()->value('quantity');
            if ($have + 0.0001 < $quantity) {
                throw new InvalidArgumentException('Estoque insuficiente na loja de origem (tem '.rtrim(rtrim(number_format($have, 3, ',', ''), '0'), ',').').');
            }
            $this->storeStock($from, $p->id, -$quantity);
            $this->storeStock($to, $p->id, $quantity);
            foreach ([[$from, -$quantity], [$to, $quantity]] as [$store, $q]) {
                DB::table('stock_movements')->insert([
                    'id' => Schema::newId(), 'tenant_id' => $p->tenant_id, 'product_id' => $p->id, 'store_id' => $store,
                    'type' => 'transfer', 'quantity' => $q, 'balance_after' => (float) $p->stock_quantity,
                    'reason' => 'Transferência entre lojas', 'created_by' => $viewer->id, 'created_at' => $this->now(),
                ]);
            }
        });
    }

    /** Cria ou edita uma loja. */
    public function saveStore(string $tenantId, array $d): array
    {
        $name = trim((string) ($d['name'] ?? ''));
        if ($name === '') {
            throw new InvalidArgumentException('Informe o nome da loja.');
        }
        $row = ['name' => mb_substr($name, 0, 120), 'address' => $d['address'] ?? null, 'phone' => $d['phone'] ?? null, 'updated_at' => $this->now()];
        if (! empty($d['id'])) {
            $this->store($tenantId, (string) $d['id']);
            DB::table('stores')->where('id', $d['id'])->update($row);
            $id = (string) $d['id'];
        } else {
            $id = Schema::newId();
            DB::table('stores')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'is_active' => true, 'created_at' => $this->now()]);
        }

        return (array) DB::table('stores')->find($id);
    }

    /** Desativa a loja; recusa se houver caixa aberto ou estoque nela. */
    public function deleteStore(string $tenantId, string $id): void
    {
        $this->store($tenantId, $id);
        if (DB::table('cash_registers')->where('store_id', $id)->where('status', 'open')->exists()) {
            throw new InvalidArgumentException('Feche o caixa desta loja antes de excluí-la.');
        }
        if (DB::table('store_inventory')->where('store_id', $id)->where('quantity', '>', 0)->exists()) {
            throw new InvalidArgumentException('A loja ainda tem estoque. Transfira para outra loja antes de excluir.');
        }
        DB::table('stores')->where('id', $id)->update(['is_active' => false, 'updated_at' => $this->now()]);
    }

    public function sale(string $id): array
    {
        $o = (array) DB::table('service_orders')->find($id);
        $o['payment_details'] = $this->decode($o['payment_details'] ?? null);
        $o['fiscal_data'] = $this->decode($o['fiscal_data'] ?? null);
        $o['items'] = DB::table('service_order_items')->where('service_order_id', $id)->get()->map(fn ($r) => (array) $r)->all();
        $o['receivables'] = DB::table('accounts_receivable')->where('service_order_id', $id)->orderBy('installment_number')->get()->map(fn ($r) => (array) $r)->all();
        $o['returns'] = DB::table('sale_returns')->where('service_order_id', $id)->orderBy('created_at')->get()
            ->map(fn ($r) => ['items' => $this->decode($r->items)] + (array) $r)->all();
        $o['returned_total'] = round((float) array_sum(array_column($o['returns'], 'total')), 2);

        return $o;
    }

    // ------------------------------------------------------------------ apoio

    /** @param  ?array  $table  tabela de preço do cliente (PriceTableService::forContact) */
    private function items(string $tenantId, array $raw, bool $canChangePrice, ?array $table = null): array
    {
        $out = [];
        $ids = array_filter(array_column($raw, 'product_id'));
        $products = DB::table('products')->where('tenant_id', $tenantId)->whereIn('id', $ids)->get()->keyBy('id');
        foreach ($raw as $i) {
            $qty = round((float) ($i['quantity'] ?? 0), 3);
            if ($qty <= 0) {
                throw new InvalidArgumentException('A quantidade de cada item deve ser maior que zero.');
            }
            $pid = $i['product_id'] ?? null;
            $product = $pid ? ($products[$pid] ?? null) : null;
            if ($pid && ! $product) {
                throw new InvalidArgumentException('Produto não encontrado.');
            }
            if ($product && ($product->product_type ?? '') === 'variable') {
                throw new InvalidArgumentException('"'.$product->name.'" tem variações: escolha o tamanho/cor.');
            }
            $price = round((float) ($i['unit_price'] ?? 0), 2);
            $rule = $product ? PriceRules::apply($product, $qty) : null;
            $promoPrice = $rule && abs($price - $rule['unit_price']) < 0.001;
            $tablePrice = $product ? PriceTableService::price($table, $product) : null;
            if ($product && ! $canChangePrice && ! $promoPrice && abs($price - (float) $product->unit_price) > 0.001
                && ($tablePrice === null || abs($price - $tablePrice) > 0.001)) {
                throw new InvalidArgumentException('Você não tem permissão para alterar o preço de "'.$product->name.'".');
            }
            if ($price < 0) {
                throw new InvalidArgumentException('Preço inválido.');
            }
            $itemDiscount = round(max(0, (float) ($i['discount'] ?? 0)), 2);
            if ($itemDiscount > round($qty * $price, 2)) {
                throw new InvalidArgumentException('O desconto do item é maior que o valor dele.');
            }
            $desc = trim((string) ($i['description'] ?? '')) ?: ($product->name ?? '');
            if ($desc === '') {
                throw new InvalidArgumentException('Informe a descrição de cada item.');
            }
            $out[] = [
                'product_id' => $product->id ?? null,
                'description' => mb_substr($desc, 0, 500),
                'quantity' => $qty,
                'unit_price' => $price,
                'discount' => $itemDiscount,
                // Desconto que vem da promoção (leve X pague Y): não conta como desconto do operador
                'promo_discount' => $promoPrice ? min($itemDiscount, $rule['discount']) : 0.0,
                'track_stock' => $product && ($product->product_type ?? 'product') !== 'service',
            ];
        }

        return $out;
    }

    /** A empresa tem maquininha ativa? Então cartão só entra com transação aprovada. */
    private function hasActiveTerminal(string $tenantId): bool
    {
        return DB::table('tef_terminals')->where('tenant_id', $tenantId)->where('is_active', true)->exists();
    }

    /**
     * Confere a transação da maquininha informada no pagamento e devolve os dados
     * que vão para o comprovante e para a NFC-e (NSU, autorização, bandeira).
     */
    private function tefPayment(string $tenantId, array $p, string $method, float $amount, ?string $orderId): ?array
    {
        $id = (string) ($p['tef_transaction_id'] ?? '');
        if ($id === '') {
            return null;
        }
        $tx = DB::table('tef_transactions')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $tx) {
            throw new InvalidArgumentException('Transação da maquininha não encontrada.');
        }
        if ($tx->kind !== 'sale' || $tx->status !== 'approved') {
            throw new InvalidArgumentException('A transação da maquininha não foi aprovada.');
        }
        if (abs((float) $tx->amount - $amount) > 0.009) {
            throw new InvalidArgumentException('O valor do pagamento não é o mesmo que passou na maquininha (R$ '.number_format((float) $tx->amount, 2, ',', '.').').');
        }
        if ($tx->service_order_id && $orderId && $tx->service_order_id !== $orderId) {
            throw new InvalidArgumentException('Esta transação da maquininha já está em outra venda.');
        }
        $other = DB::table('service_orders')->where('tenant_id', $tenantId)
            ->when($orderId, fn ($q) => $q->where('id', '!=', $orderId))
            ->where('payment_details', 'like', '%'.$id.'%')->exists();
        if ($other) {
            throw new InvalidArgumentException('Esta transação da maquininha já está em outra venda.');
        }
        $expected = self::CARD_TEF[$method] ?? null;
        if ($expected && $tx->method !== $expected) {
            throw new InvalidArgumentException('A maquininha capturou '.$tx->method.', e a venda está lançada em outra forma.');
        }

        // CNPJ da credenciadora, para a NFC-e: fica no cadastro da maquininha
        $acquirerCnpj = (string) (($this->decode(DB::table('tef_terminals')->where('id', $tx->terminal_id)->value('settings')))['cnpj_credenciadora'] ?? '');

        return array_filter([
            'tef_transaction_id' => (string) $tx->id,
            'tef_acquirer_cnpj' => preg_replace('/\D/', '', $acquirerCnpj) ?: null,
            'tef_nsu' => $tx->nsu,
            'tef_authorization' => $tx->authorization_code,
            'tef_brand' => $tx->brand,
            'tef_last4' => $tx->card_last4,
            'tef_acquirer' => $tx->acquirer,
            'tef_simulated' => (bool) $tx->simulated ?: null,
        ], fn ($v) => $v !== null);
    }

    private function payments(array $raw, ?string $tenantId = null, ?array $perms = null, ?string $orderId = null): array
    {
        $out = [];
        $requiresTef = $tenantId && $perms !== null && ! $perms['can_card_without_tef'] && $this->hasActiveTerminal($tenantId);
        foreach ($raw as $p) {
            $m = (string) ($p['method'] ?? '');
            $amount = round((float) ($p['amount'] ?? 0), 2);
            if ($amount <= 0) {
                continue;
            }
            if (! in_array($m, self::METHODS, true)) {
                throw new InvalidArgumentException('Forma de pagamento inválida: '.$m);
            }
            $row = ['method' => $m, 'amount' => $amount];
            if (in_array($m, self::CARD_METHODS, true) && $tenantId) {
                $tef = $this->tefPayment($tenantId, $p, $m, $amount, $orderId);
                if ($tef) {
                    $row += $tef;
                } elseif ($requiresTef) {
                    throw new InvalidArgumentException('Esta loja cobra cartão pela maquininha. Passe o cartão na maquininha antes de concluir a venda.');
                }
            } elseif (isset($p['tef_transaction_id'])) {
                throw new InvalidArgumentException('Só cartão de crédito e débito usam a maquininha.');
            }
            if (in_array($m, ['credit_card', 'credit_installments', 'carne', 'boleto', 'internal_credit'], true)) {
                $row['installments'] = max(1, min(48, (int) ($p['installments'] ?? 1)));
            }
            if (in_array($m, self::ON_ACCOUNT, true)) {
                $row['first_due'] = ! empty($p['first_due']) ? Carbon::parse($p['first_due'])->toDateString() : now()->addMonth()->toDateString();
            }
            $out[] = $row;
        }

        return $out;
    }

    /** Parcelas de crediário. Ao editar, as não pagas são refeitas. */
    private function receivables(string $tenantId, string $orderId, ?string $contactId, array $payments): void
    {
        if (DB::table('accounts_receivable')->where('service_order_id', $orderId)->where('status', 'paid')->exists()) {
            return;
        }
        DB::table('accounts_receivable')->where('service_order_id', $orderId)->delete();
        foreach ($payments as $p) {
            if (! in_array($p['method'], self::ON_ACCOUNT, true)) {
                continue;
            }
            $n = $p['installments'] ?? 1;
            $base = floor($p['amount'] / $n * 100) / 100;
            $first = Carbon::parse($p['first_due']);
            for ($k = 1; $k <= $n; $k++) {
                $value = $k === $n ? round($p['amount'] - $base * ($n - 1), 2) : $base;
                DB::table('accounts_receivable')->insert([
                    'id' => Schema::newId(), 'tenant_id' => $tenantId, 'contact_id' => $contactId, 'service_order_id' => $orderId,
                    'installment_number' => $k, 'total_installments' => $n, 'amount' => $value,
                    'due_date' => $first->copy()->addMonthsNoOverflow($k - 1)->toDateString(), 'status' => 'pending',
                    'payment_method' => $p['method'], 'created_at' => $this->now(), 'updated_at' => $this->now(),
                ]);
            }
        }
    }

    private function restock(object $order, Viewer $viewer, string $reason): void
    {
        if ($order->status === 'cancelled') {
            return;
        }
        $items = DB::table('service_order_items')->where('service_order_id', $order->id)->whereNotNull('product_id')->get();
        foreach ($items as $i) {
            if ($this->wasMoved($order->id, $i->product_id)) {
                $this->moveStock($order->tenant_id, $i->product_id, (float) $i->quantity, 'return', $viewer, $order->id, $order->store_id, $reason);
            }
        }
    }

    /**
     * Toda mudança de estoque passa por aqui: saldo do produto, saldo da loja, lotes e o histórico.
     * Kit não tem estoque próprio: a mudança vai para cada componente, na proporção da composição.
     *
     * @param  array{batch?:?string, expiry_date?:?string, manufactured_at?:?string}|null  $batch  lote da entrada/saída (sem ele a saída baixa do lote que vence primeiro)
     */
    public function moveStock(string $tenantId, string $productId, float $delta, string $type, Viewer $viewer, ?string $orderId, ?string $storeId, ?string $reason = null, ?float $unitCost = null, ?array $batch = null): void
    {
        $product = DB::table('products')->where('id', $productId)->lockForUpdate()->first(['stock_quantity', 'product_type', 'name']);
        $kind = $product->product_type ?? 'product';
        if ($kind === 'variable') {
            throw new InvalidArgumentException('"'.$product->name.'" tem variações: escolha o tamanho/cor.');
        }
        if ($kind === 'kit') {
            $components = DB::table('product_components as c')->join('products as p', 'p.id', '=', 'c.component_id')
                ->where('c.kit_id', $productId)->get(['c.component_id', 'c.quantity', 'p.product_type']);
            foreach ($components as $c) {
                if (($c->product_type ?? 'product') !== 'service') {
                    $this->moveStock($tenantId, $c->component_id, round($delta * (float) $c->quantity, 3), $type, $viewer, $orderId, $storeId,
                        mb_substr('Kit '.$product->name.($reason ? ' · '.$reason : ''), 0, 250));
                }
            }

            return;
        }
        $current = (float) ($product->stock_quantity ?? 0);
        $balance = round($current + $delta, 3);
        DB::table('products')->where('id', $productId)->update(['stock_quantity' => $balance, 'updated_at' => $this->now()]);
        // Vendas só mexem no estoque da loja quando o produto já é controlado nela (tem saldo lançado)
        if ($storeId && (! in_array($type, ['sale', 'return'], true) || DB::table('store_inventory')->where('store_id', $storeId)->where('product_id', $productId)->exists())) {
            $this->storeStock($storeId, $productId, $delta);
        }
        $movementId = Schema::newId();
        DB::table('stock_movements')->insert([
            'id' => $movementId, 'tenant_id' => $tenantId, 'product_id' => $productId, 'store_id' => $storeId,
            'service_order_id' => $orderId, 'type' => $type, 'quantity' => round($delta, 3), 'balance_after' => $balance,
            'reason' => $reason, 'created_by' => $viewer->id ?: null, 'created_at' => $this->now(),
            'unit_cost' => $unitCost !== null ? round($unitCost, 4) : null,
        ]);
        app(BatchService::class)->apply($tenantId, $productId, $movementId, $delta, $type, $orderId, $batch, $unitCost);
    }

    /** Kit e produto com variações não têm saldo próprio. */
    public function ownStock(object $p): void
    {
        $type = $p->product_type ?? 'product';
        if ($type === 'kit') {
            throw new InvalidArgumentException('"'.$p->name.'" é kit: o estoque é o dos componentes.');
        }
        if ($type === 'variable') {
            throw new InvalidArgumentException('"'.$p->name.'" tem variações: o estoque é o de cada variação.');
        }
    }

    /** A venda baixou estoque deste produto? Para kit, olha os componentes. */
    private function wasMoved(string $orderId, string $productId): bool
    {
        $type = DB::table('products')->where('id', $productId)->value('product_type');
        if ($type === 'service') {
            return false;
        }
        $ids = $type === 'kit' ? DB::table('product_components')->where('kit_id', $productId)->pluck('component_id')->all() : [$productId];

        return $ids && DB::table('stock_movements')->where('service_order_id', $orderId)->whereIn('product_id', $ids)->exists();
    }

    private function storeStock(string $storeId, string $productId, float $delta): void
    {
        $row = DB::table('store_inventory')->where('store_id', $storeId)->where('product_id', $productId)->lockForUpdate()->first();
        if ($row) {
            DB::table('store_inventory')->where('id', $row->id)->update(['quantity' => round((float) $row->quantity + $delta, 3), 'updated_at' => $this->now()]);
        } else {
            DB::table('store_inventory')->insert(['id' => Schema::newId(), 'store_id' => $storeId, 'product_id' => $productId, 'quantity' => round($delta, 3), 'updated_at' => $this->now()]);
        }
    }

    public function store(string $tenantId, string $storeId): object
    {
        $s = DB::table('stores')->where('id', $storeId)->where('tenant_id', $tenantId)->where('is_active', true)->first();
        if (! $s) {
            throw new InvalidArgumentException('Loja não encontrada.');
        }

        return $s;
    }

    private function openRegisterRow(string $id): object
    {
        $r = DB::table('cash_registers')->where('id', $id)->first();
        if (! $r || $r->status !== 'open') {
            throw new InvalidArgumentException('O caixa não está aberto.');
        }

        return $r;
    }

    private function decode(mixed $v): array
    {
        return is_array($v) ? $v : (json_decode((string) $v, true) ?: []);
    }

    private function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s.u');
    }
}
