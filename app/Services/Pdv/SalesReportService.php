<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Relatório de vendas do PDV por período: totais, vendas por dia, comissão por vendedor
 * e curva ABC dos produtos (A = 80% do faturamento, B = os 15% seguintes, C = o resto).
 * Vendedor = quem foi indicado na venda (assigned_to) ou, se ninguém, quem lançou.
 */
class SalesReportService
{
    public function sales(string $tenantId, string $from, string $to, ?string $storeId = null): array
    {
        try {
            $start = Carbon::parse($from)->startOfDay();
            $end = Carbon::parse($to)->endOfDay();
        } catch (\Throwable) {
            throw new InvalidArgumentException('Período inválido.');
        }
        if ($end->lt($start) || $start->diffInDays($end) > 366) {
            throw new InvalidArgumentException('Escolha um período de até um ano.');
        }
        $orders = DB::table('service_orders')->where('tenant_id', $tenantId)->whereIn('status', ['completed', 'delivered'])
            ->whereBetween('completed_at', [$start, $end])
            ->when($storeId, fn ($q) => $q->where('store_id', $storeId))
            ->get(['id', 'total_value', 'discount_value', 'completed_at', 'assigned_to', 'created_by']);
        $ids = $orders->pluck('id')->all();
        $returns = $ids ? DB::table('sale_returns')->whereIn('service_order_id', $ids)->get(['service_order_id', 'total', 'items']) : collect();
        $returnedByOrder = $returns->groupBy('service_order_id')->map(fn ($r) => (float) $r->sum('total'));

        // Itens com comissão própria do produto (o resto usa a comissão do vendedor)
        $items = $ids ? DB::table('service_order_items as i')->leftJoin('products as p', 'p.id', '=', 'i.product_id')->whereIn('i.service_order_id', $ids)
            ->get(['i.id', 'i.service_order_id', 'i.total', 'p.commission_percent'])->groupBy('service_order_id') : collect();

        // Valor devolvido de cada item (a devolução de um item não mexe na comissão dos outros)
        $returnedByItem = [];
        foreach ($returns as $r) {
            foreach ((array) json_decode((string) $r->items, true) as $ri) {
                $returnedByItem[$ri['item_id'] ?? ''] = ($returnedByItem[$ri['item_id'] ?? ''] ?? 0) + (float) ($ri['value'] ?? 0);
            }
        }

        $byDay = [];
        $bySeller = [];
        $saleShares = [];
        foreach ($orders as $o) {
            $net = (float) $o->total_value - ($returnedByOrder[$o->id] ?? 0);
            $day = substr((string) $o->completed_at, 0, 10);
            $byDay[$day] = round(($byDay[$day] ?? 0) + $net, 2);
            $seller = $o->assigned_to ?: $o->created_by;
            $key = $seller ?: 'none';
            $bySeller[$key] ??= ['user_id' => $seller, 'name' => null, 'count' => 0, 'total' => 0.0, 'commission_percent' => null, 'commission' => 0.0];
            $bySeller[$key]['count']++;
            $bySeller[$key]['total'] = round($bySeller[$key]['total'] + $net, 2);
            // Parte da venda com comissão do produto: [valor líquido, % do produto]; o que sobra fica com a % do vendedor
            $its = $items[$o->id] ?? collect();
            $itemsGross = (float) $its->sum('total');
            // Desconto da venda repartido pelos itens, como na devolução
            $factor = $itemsGross > 0 ? (float) $o->total_value / $itemsGross : 0;
            foreach ($its as $it) {
                if ($it->commission_percent !== null) {
                    $saleShares[$key][] = [max(0, (float) $it->total * $factor - ($returnedByItem[$it->id] ?? 0)), (float) $it->commission_percent];
                }
            }
        }
        $userIds = array_filter(array_column($bySeller, 'user_id'));
        $names = DB::table('profiles')->whereIn('id', $userIds)->pluck('full_name', 'id');
        $rates = DB::table('pdv_permissions')->where('tenant_id', $tenantId)->whereIn('user_id', $userIds)->pluck('commission_percent', 'user_id');
        foreach ($bySeller as &$s) {
            $s['name'] = $s['user_id'] ? ($names[$s['user_id']] ?? 'Usuário') : 'Sem vendedor';
            $rate = $s['user_id'] && isset($rates[$s['user_id']]) ? (float) $rates[$s['user_id']] : null;
            $s['commission_percent'] = $rate;
            $own = array_sum(array_column($saleShares[$s['user_id'] ?: 'none'] ?? [], 0));
            $productCommission = array_sum(array_map(fn ($p) => $p[0] * $p[1] / 100, $saleShares[$s['user_id'] ?: 'none'] ?? []));
            $s['commission'] = round($productCommission + ($rate ? ($s['total'] - $own) * $rate / 100 : 0), 2);
        }
        unset($s);
        usort($bySeller, fn ($a, $b) => $b['total'] <=> $a['total']);
        ksort($byDay);

        $gross = round((float) $orders->sum('total_value'), 2);
        $returned = round((float) $returns->sum('total'), 2);

        return [
            'from' => $start->toDateString(),
            'to' => $end->toDateString(),
            'count' => $orders->count(),
            'gross' => $gross,
            'returns' => $returned,
            'net' => round($gross - $returned, 2),
            'discounts' => round((float) $orders->sum('discount_value') + ($ids ? (float) DB::table('service_order_items')->whereIn('service_order_id', $ids)->sum('discount') : 0), 2),
            'average_ticket' => $orders->count() ? round($gross / $orders->count(), 2) : 0.0,
            'by_day' => array_map(fn ($d, $v) => ['date' => $d, 'total' => $v], array_keys($byDay), $byDay),
            'by_seller' => $bySeller,
            'products' => $this->abc($ids),
        ];
    }

    /** Produtos vendidos com a classe da curva ABC pelo faturamento. */
    private function abc(array $orderIds): array
    {
        if (! $orderIds) {
            return [];
        }
        $rows = DB::table('service_order_items as i')->leftJoin('products as p', 'p.id', '=', 'i.product_id')
            ->whereIn('i.service_order_id', $orderIds)
            ->groupBy('i.product_id', 'i.description', 'p.name', 'p.cost_price')
            ->selectRaw('i.product_id, COALESCE(p.name, i.description) as name, SUM(i.quantity) as quantity, SUM(i.total) as revenue, MAX(p.cost_price) as cost_price')
            ->orderByDesc('revenue')->limit(500)->get();
        $sum = (float) $rows->sum('revenue');
        $acc = 0.0;
        $out = [];
        foreach ($rows as $r) {
            $revenue = round((float) $r->revenue, 2);
            // A classe vem da fatia acumulada antes do item: o primeiro item sempre é A
            $class = $sum <= 0 || $acc / $sum < 0.8 ? 'A' : ($acc / $sum < 0.95 ? 'B' : 'C');
            $acc += $revenue;
            $cost = $r->cost_price !== null ? round((float) $r->cost_price * (float) $r->quantity, 2) : null;
            $out[] = [
                'product_id' => $r->product_id, 'name' => $r->name, 'quantity' => round((float) $r->quantity, 3), 'revenue' => $revenue,
                'share' => $sum > 0 ? round($revenue / $sum * 100, 2) : 0.0, 'class' => $class,
                'profit' => $cost !== null && (float) $r->cost_price > 0 ? round($revenue - $cost, 2) : null,
            ];
        }

        return $out;
    }
}
