<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * DRE gerencial (por competência, mês a mês) e fluxo de caixa (o que já aconteceu e a projeção pelas
 * contas a pagar, a receber e contas fixas). Os números saem do que o sistema já registra: vendas do
 * PDV, devoluções, custo dos produtos vendidos, taxa da maquininha, contas a pagar e lançamentos.
 */
class FinanceReportService
{
    public function __construct(private readonly LedgerService $ledger) {}

    /** @return array{months: array, total: array} */
    /** Com centro de custo, a DRE mostra só o que foi lançado nele: contas a pagar e a receber e lançamentos (as vendas do PDV não têm centro de custo). */
    public function dre(string $tenantId, ?string $from, ?string $to, ?string $costCenterId = null): array
    {
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $from = CarbonImmutable::parse($this->isDate($from) ? $from : now($tz)->startOfMonth()->toDateString(), $tz)->startOfMonth();
        $to = CarbonImmutable::parse($this->isDate($to) ? $to : now($tz)->toDateString(), $tz)->endOfMonth();
        if ($from->gt($to) || $from->diffInMonths($to) > 23) {
            throw new InvalidArgumentException('Escolha um período de até 24 meses.');
        }
        $months = [];
        for ($m = $from; $m->lte($to); $m = $m->addMonth()) {
            $months[] = $this->month($tenantId, $m, $m->endOfMonth(), $tz, $costCenterId);
        }
        $total = ['label' => 'Total'];
        foreach (['gross', 'discounts', 'returns', 'net', 'cogs', 'gross_profit', 'card_fees', 'other_income', 'expenses', 'result'] as $k) {
            $total[$k] = round(array_sum(array_column($months, $k)), 2);
        }
        $cats = [];
        foreach (['income_by_category', 'expenses_by_category'] as $k) {
            $sum = [];
            foreach ($months as $m) {
                foreach ($m[$k] as $name => $v) {
                    $sum[$name] = round(($sum[$name] ?? 0) + $v, 2);
                }
            }
            arsort($sum);
            $total[$k] = $sum;
        }
        $total['margin'] = $total['net'] > 0 ? round($total['result'] / $total['net'] * 100, 1) : null;

        return ['months' => $months, 'total' => $total];
    }

    private function month(string $tenantId, CarbonImmutable $start, CarbonImmutable $end, string $tz, ?string $cc = null): array
    {
        $a = $start->startOfDay()->utc()->format('Y-m-d H:i:s');
        $b = $end->endOfDay()->utc()->format('Y-m-d H:i:s');
        $d1 = $start->toDateString();
        $d2 = $end->toDateString();
        $sales = DB::table('service_orders')->where('tenant_id', $tenantId)->whereIn('status', ['completed', 'delivered'])
            ->whereRaw('coalesce(completed_at, created_at) between ? and ?', [$a, $b]);
        if ($cc) {
            $sales->whereRaw('1 = 0');
        }
        $net = (float) (clone $sales)->sum('total_value');
        // Desconto da venda e dos itens (o total da venda já vem com os dois descontados).
        $discounts = (float) (clone $sales)->sum('discount_value')
            + (float) DB::table('service_order_items')->whereIn('service_order_id', (clone $sales)->select('id'))->sum('discount');
        $returns = $cc ? 0.0 : (float) DB::table('sale_returns')->where('tenant_id', $tenantId)->whereBetween('created_at', [$a, $b])->sum('total');
        // Custo do que saiu nas vendas menos o que voltou nas devoluções; sem custo na movimentação, usa o custo do cadastro.
        $cogs = $cc ? 0.0 : (float) DB::table('stock_movements as m')->join('products as p', 'p.id', '=', 'm.product_id')
            ->where('m.tenant_id', $tenantId)->whereIn('m.type', ['sale', 'return'])->whereBetween('m.created_at', [$a, $b])
            ->value(DB::raw('sum(-m.quantity * coalesce(m.unit_cost, p.cost_price, 0))'));
        $fees = $cc ? 0.0 : (float) DB::table('finance_transactions')->where('tenant_id', $tenantId)->where('source', 'pdv_close')->where('direction', 'out')
            ->where('description', 'like', 'Taxa da maquininha%')->whereBetween('date', [$d1, $d2])->sum('amount');

        // Despesas por competência: contas a pagar pelo vencimento + saídas lançadas à mão ou pela conciliação.
        $expenses = [];
        $add = function (array &$bag, ?string $name, float $v) {
            $name = $name ?: 'Sem categoria';
            $bag[$name] = round(($bag[$name] ?? 0) + $v, 2);
        };
        foreach (DB::table('accounts_payable as p')->leftJoin('finance_categories as c', 'c.id', '=', 'p.category_id')
            ->where('p.tenant_id', $tenantId)->where('p.status', '!=', 'cancelled')->whereBetween('p.due_date', [$d1, $d2])->when($cc, fn ($q) => $q->where('p.cost_center_id', $cc))
            ->groupBy('c.name')->get([DB::raw('c.name as name'), DB::raw('sum(coalesce(p.paid_amount, p.amount)) as v')]) as $r) {
            $add($expenses, $r->name, (float) $r->v);
        }
        $income = [];
        foreach (DB::table('finance_transactions as t')->leftJoin('finance_categories as c', 'c.id', '=', 't.category_id')
            ->where('t.tenant_id', $tenantId)->whereIn('t.source', ['manual', 'bank'])->whereBetween('t.date', [$d1, $d2])->when($cc, fn ($q) => $q->where('t.cost_center_id', $cc))
            ->groupBy('t.direction', 'c.name')->get(['t.direction', DB::raw('c.name as name'), DB::raw('sum(t.amount) as v')]) as $r) {
            $r->direction === 'out' ? $add($expenses, $r->name, (float) $r->v) : $add($income, $r->name, (float) $r->v);
        }
        // Contas a receber avulsas (sem venda), pelo vencimento.
        foreach (DB::table('accounts_receivable as r')->leftJoin('finance_categories as c', 'c.id', '=', 'r.category_id')
            ->where('r.tenant_id', $tenantId)->whereNull('r.service_order_id')->where('r.status', '!=', 'cancelled')->whereBetween('r.due_date', [$d1, $d2])->when($cc, fn ($q) => $q->where('r.cost_center_id', $cc))
            ->groupBy('c.name')->get([DB::raw('c.name as name'), DB::raw('sum(r.amount) as v')]) as $r) {
            $add($income, $r->name, (float) $r->v);
        }
        arsort($expenses);
        arsort($income);
        $netRevenue = round($net - $returns, 2);
        $grossProfit = round($netRevenue - $cogs, 2);
        $otherIncome = round(array_sum($income), 2);
        $exp = round(array_sum($expenses), 2);
        $result = round($grossProfit - $fees + $otherIncome - $exp, 2);

        return [
            'label' => $start->locale('pt_BR')->translatedFormat('M/Y'), 'month' => $start->format('Y-m'),
            'gross' => round($net + $discounts, 2), 'discounts' => round($discounts, 2), 'returns' => round($returns, 2), 'net' => $netRevenue,
            'cogs' => round($cogs, 2), 'gross_profit' => $grossProfit, 'card_fees' => round($fees, 2), 'other_income' => $otherIncome,
            'income_by_category' => $income, 'expenses' => $exp, 'expenses_by_category' => $expenses, 'result' => $result,
            'margin' => $netRevenue > 0 ? round($result / $netRevenue * 100, 1) : null,
        ];
    }

    /**
     * Fluxo de caixa. Realizado: entradas e saídas das contas, mês a mês, nos últimos meses (sem as
     * transferências entre contas). Projetado: saldo de hoje + a receber − a pagar − contas fixas que
     * ainda não viraram conta, dia a dia; o que está vencido entra hoje.
     */
    public function cashflow(string $tenantId, int $days = 90, int $pastMonths = 6): array
    {
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $days = max(7, min(365, $days));
        $today = CarbonImmutable::now($tz)->startOfDay();
        $end = $today->addDays($days - 1);

        $realized = [];
        $since = $today->startOfMonth()->subMonths(max(0, min(24, $pastMonths) - 1));
        foreach (DB::table('finance_transactions as t')->join('finance_accounts as a', 'a.id', '=', 't.account_id')
            ->where('t.tenant_id', $tenantId)->where('t.source', '!=', 'transfer')->where('t.date', '>=', $since->toDateString())->where('t.date', '<=', $today->toDateString())
            ->groupBy(DB::raw("date_format(t.date, '%Y-%m')"), 't.direction')
            ->get([DB::raw("date_format(t.date, '%Y-%m') as ym"), 't.direction', DB::raw('sum(t.amount) as v')]) as $r) {
            $realized[$r->ym] ??= ['month' => $r->ym, 'in' => 0.0, 'out' => 0.0];
            $realized[$r->ym][$r->direction] = round((float) $r->v, 2);
        }
        $list = [];
        for ($m = $since; $m->lte($today); $m = $m->addMonth()) {
            $row = $realized[$m->format('Y-m')] ?? ['month' => $m->format('Y-m'), 'in' => 0.0, 'out' => 0.0];
            $row['label'] = $m->locale('pt_BR')->translatedFormat('M/Y');
            $row['net'] = round($row['in'] - $row['out'], 2);
            $list[] = $row;
        }

        $accounts = array_filter($this->ledger->accounts($tenantId), fn ($a) => (bool) $a['is_active']);
        $opening = round(array_sum(array_map(fn ($a) => (float) $a['balance'], $accounts)), 2);
        // Lançamento com data futura sai do saldo de hoje e entra no dia dele.
        $future = DB::table('finance_transactions')->where('tenant_id', $tenantId)->whereIn('account_id', array_column($accounts, 'id'))
            ->where('date', '>', $today->toDateString())->get(['date', 'direction', 'amount', 'description', 'source']);
        foreach ($future as $t) {
            $opening = round($opening - ($t->direction === 'in' ? 1 : -1) * (float) $t->amount, 2);
        }
        $flows = [];
        $put = function (string $date, string $dir, float $v, string $what) use (&$flows, $today) {
            $date = max($date, $today->toDateString());
            $flows[$date] ??= ['in' => 0.0, 'out' => 0.0, 'items' => []];
            $flows[$date][$dir] = round($flows[$date][$dir] + $v, 2);
            if (count($flows[$date]['items']) < 8) {
                $flows[$date]['items'][] = ['direction' => $dir, 'amount' => round($v, 2), 'description' => $what];
            }
        };
        foreach ($future as $t) {
            if ($t->source !== 'transfer' && substr((string) $t->date, 0, 10) <= $end->toDateString()) {
                $put(substr((string) $t->date, 0, 10), $t->direction, (float) $t->amount, $t->description ?: 'Lançamento');
            }
        }
        foreach (DB::table('accounts_receivable as r')->leftJoin('contacts as c', 'c.id', '=', 'r.contact_id')->where('r.tenant_id', $tenantId)
            ->whereIn('r.status', ['pending', 'overdue'])->where('r.due_date', '<=', $end->toDateString())
            ->get(['r.due_date', 'r.amount', 'r.description', 'c.name']) as $r) {
            $put(substr((string) $r->due_date, 0, 10), 'in', (float) $r->amount, trim(($r->name ? $r->name.' · ' : '').($r->description ?: 'Parcela')));
        }
        $payRec = [];
        foreach (DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('status', 'pending')->where('due_date', '<=', $end->toDateString())
            ->get(['due_date', 'amount', 'description', 'supplier_name', 'recurring_id']) as $p) {
            $put(substr((string) $p->due_date, 0, 10), 'out', (float) $p->amount, $p->description.($p->supplier_name ? ' · '.$p->supplier_name : ''));
            if ($p->recurring_id) {
                $payRec[$p->recurring_id.'|'.substr((string) $p->due_date, 0, 7)] = true;
            }
        }
        // Contas fixas dos próximos meses que ainda não foram lançadas como conta a pagar.
        $made = DB::table('accounts_payable')->where('tenant_id', $tenantId)->whereNotNull('recurring_id')->where('due_date', '>=', $today->startOfMonth()->toDateString())
            ->get(['recurring_id', 'due_date'])->mapWithKeys(fn ($p) => [$p->recurring_id.'|'.substr((string) $p->due_date, 0, 7) => true])->all();
        foreach (DB::table('finance_recurring')->where('tenant_id', $tenantId)->where('is_active', true)->get() as $r) {
            for ($m = $today->startOfMonth(); $m->lte($end); $m = $m->addMonth()) {
                $due = $m->addDays(min((int) $r->day_of_month, $m->daysInMonth) - 1);
                if ($due->lt($today) || $due->gt($end) || isset($made[$r->id.'|'.$m->format('Y-m')]) || ($r->last_month && $r->last_month >= $m->format('Y-m'))) {
                    continue;
                }
                $put($due->toDateString(), 'out', (float) $r->amount, $r->description.' (conta fixa)');
            }
        }
        ksort($flows);
        $balance = $opening;
        $rows = [];
        $firstNegative = null;
        $lowest = ['date' => $today->toDateString(), 'balance' => $opening];
        foreach ($flows as $date => $f) {
            $balance = round($balance + $f['in'] - $f['out'], 2);
            $rows[] = ['date' => $date, 'in' => $f['in'], 'out' => $f['out'], 'balance' => $balance, 'items' => $f['items']];
            if ($balance < 0 && ! $firstNegative) {
                $firstNegative = $date;
            }
            if ($balance < $lowest['balance']) {
                $lowest = ['date' => $date, 'balance' => $balance];
            }
        }

        return [
            'realized' => $list, 'opening' => $opening, 'from' => $today->toDateString(), 'to' => $end->toDateString(), 'days' => $rows,
            'total_in' => round(array_sum(array_column($rows, 'in')), 2), 'total_out' => round(array_sum(array_column($rows, 'out')), 2),
            'closing' => $balance, 'first_negative' => $firstNegative, 'lowest' => $lowest,
            'accounts' => array_values(array_map(fn ($a) => ['name' => $a['name'], 'balance' => (float) $a['balance']], $accounts)),
        ];
    }

    private function isDate(mixed $v): bool
    {
        return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) === 1;
    }
}
