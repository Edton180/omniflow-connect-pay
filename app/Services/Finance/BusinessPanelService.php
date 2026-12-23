<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use App\Services\Pdv\PdvService;
use App\Services\Pdv\QuoteService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Painel do dono: o dia e o mês de vendas (com o mês passado no mesmo ponto), formas de pagamento,
 * produtos que mais venderam, o que vence hoje, o saldo das contas e o estoque baixo. O mesmo
 * resumo responde ao assistente no WhatsApp.
 */
class BusinessPanelService
{
    private const DONE = ['completed', 'delivered'];

    public function __construct(private readonly LedgerService $ledger) {}

    public function summary(string $tenantId, ?string $date = null): array
    {
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $day = CarbonImmutable::parse(is_string($date) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) ? $date : now($tz)->toDateString(), $tz)->startOfDay();
        $monthStart = $day->startOfMonth();
        // Mês passado até o mesmo dia, para comparar de forma justa.
        $prevStart = $monthStart->subMonth();
        $prevEnd = $prevStart->addDays(min($day->day, $prevStart->daysInMonth) - 1)->endOfDay();

        $today = $this->sales($tenantId, $day, $day->endOfDay());
        $month = $this->sales($tenantId, $monthStart, $day->endOfDay());
        $prev = $this->sales($tenantId, $prevStart, $prevEnd);
        $month['vs_prev'] = $prev['total'] > 0 ? round(($month['total'] - $prev['total']) / $prev['total'] * 100, 1) : null;
        $month['prev_total'] = $prev['total'];

        $daily = [];
        $start = $day->subDays(29);
        $rows = DB::table('service_orders')->where('tenant_id', $tenantId)->whereIn('status', self::DONE)
            ->whereRaw('coalesce(completed_at, created_at) between ? and ?', [$this->utc($start), $this->utc($day->endOfDay())])
            ->get([DB::raw('coalesce(completed_at, created_at) as at'), 'total_value']);
        foreach ($rows as $r) {
            $k = CarbonImmutable::parse($r->at, 'UTC')->setTimezone($tz)->toDateString();
            $daily[$k] = round(($daily[$k] ?? 0) + (float) $r->total_value, 2);
        }
        $series = [];
        for ($d = $start; $d->lte($day); $d = $d->addDay()) {
            $series[] = ['date' => $d->toDateString(), 'total' => $daily[$d->toDateString()] ?? 0.0];
        }

        $ds = $day->toDateString();
        $receivable = fn ($q) => $q->from('accounts_receivable')->where('tenant_id', $tenantId)->whereIn('status', ['pending', 'overdue']);
        $payable = fn ($q) => $q->from('accounts_payable')->where('tenant_id', $tenantId)->where('status', 'pending');
        $sum = fn (callable $base, string $op) => (function () use ($base, $op, $ds) {
            $q = DB::query();
            $base($q);
            $q->where('due_date', $op, $ds);

            return ['count' => (clone $q)->count(), 'total' => round((float) $q->sum('amount'), 2)];
        })();
        $accounts = array_values(array_filter($this->ledger->accounts($tenantId), fn ($a) => (bool) $a['is_active']));
        $low = DB::table('products')->where('tenant_id', $tenantId)->where('is_active', true)->where('stock_min', '>', 0)
            ->whereColumn('stock_quantity', '<=', 'stock_min')->where(fn ($q) => $q->whereNull('product_type')->orWhereNotIn('product_type', ['service', 'kit', 'variable']));

        return [
            'date' => $ds,
            'today' => $today,
            'month' => $month,
            'daily' => $series,
            'top_products' => $month['top'],
            'methods' => $month['methods'],
            'receivable_today' => $sum($receivable, '='), 'receivable_overdue' => $sum($receivable, '<'),
            'payable_today' => $sum($payable, '='), 'payable_overdue' => $sum($payable, '<'),
            'balance' => round(array_sum(array_map(fn ($a) => (float) $a['balance'], $accounts)), 2),
            'accounts' => array_map(fn ($a) => ['name' => $a['name'], 'balance' => (float) $a['balance']], $accounts),
            'low_stock' => ['count' => (clone $low)->count(), 'items' => (clone $low)->orderBy('name')->limit(8)->get(['name', 'stock_quantity', 'stock_min'])->map(fn ($r) => (array) $r)->all()],
            'open_quotes' => DB::table('pdv_quotes')->where('tenant_id', $tenantId)->whereIn('status', QuoteService::LIVE)
                ->where(fn ($q) => $q->whereNull('valid_until')->orWhere('valid_until', '>=', $day->toDateString()))->count(),
            'picking_queue' => DB::table('service_orders')->where('tenant_id', $tenantId)->whereIn('picking_status', ['pending', 'picking'])->count(),
        ];
    }

    /** Texto curto para o WhatsApp. */
    public function text(array $s, string $what = 'resumo'): string
    {
        $brl = fn ($v) => 'R$ '.number_format((float) $v, 2, ',', '.');
        $date = date('d/m', strtotime($s['date']));
        $lines = [];
        if (in_array($what, ['resumo', 'hoje'], true)) {
            $lines[] = "*Hoje ({$date})*: {$s['today']['count']} venda(s), {$brl($s['today']['total'])}".($s['today']['count'] ? ", ticket médio {$brl($s['today']['average'])}" : '');
        }
        if (in_array($what, ['resumo', 'mes'], true)) {
            $vs = $s['month']['vs_prev'] === null ? '' : ' ('.($s['month']['vs_prev'] >= 0 ? '+' : '').number_format($s['month']['vs_prev'], 1, ',', '.').'% sobre o mês passado até o mesmo dia)';
            $lines[] = "*No mês*: {$s['month']['count']} venda(s), {$brl($s['month']['total'])}{$vs}";
            if ($what === 'mes') {
                foreach ($s['methods'] as $m) {
                    $lines[] = "• {$m['label']}: {$brl($m['total'])}";
                }
            }
        }
        if (in_array($what, ['resumo', 'saldo'], true)) {
            $lines[] = "*Saldo nas contas*: {$brl($s['balance'])}";
            if ($what === 'saldo') {
                foreach ($s['accounts'] as $a) {
                    $lines[] = "• {$a['name']}: {$brl($a['balance'])}";
                }
            }
        }
        if (in_array($what, ['resumo', 'contas'], true)) {
            $lines[] = "*A receber hoje*: {$brl($s['receivable_today']['total'])}".($s['receivable_overdue']['count'] ? " · vencido: {$brl($s['receivable_overdue']['total'])} ({$s['receivable_overdue']['count']})" : '');
            $lines[] = "*A pagar hoje*: {$brl($s['payable_today']['total'])}".($s['payable_overdue']['count'] ? " · vencido: {$brl($s['payable_overdue']['total'])} ({$s['payable_overdue']['count']})" : '');
        }
        if ($what === 'top') {
            $lines[] = '*Mais vendidos no mês*';
            foreach ($s['top_products'] as $i => $p) {
                $lines[] = ($i + 1).". {$p['name']}: ".rtrim(rtrim(number_format($p['quantity'], 3, ',', '.'), '0'), ',')." un · {$brl($p['total'])}";
            }
            if (! $s['top_products']) {
                $lines[] = 'Nenhuma venda no mês ainda.';
            }
        }
        if (in_array($what, ['resumo', 'estoque'], true) && ($s['low_stock']['count'] || $what === 'estoque')) {
            $lines[] = "*Estoque baixo*: {$s['low_stock']['count']} produto(s)";
            if ($what === 'estoque') {
                foreach ($s['low_stock']['items'] as $p) {
                    $lines[] = "• {$p['name']}: ".(float) $p['stock_quantity'].' (mínimo '.(float) $p['stock_min'].')';
                }
            }
        }

        return implode("\n", $lines);
    }

    private function sales(string $tenantId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $orders = DB::table('service_orders')->where('tenant_id', $tenantId)->whereIn('status', self::DONE)
            ->whereRaw('coalesce(completed_at, created_at) between ? and ?', [$this->utc($from), $this->utc($to)]);
        $count = (clone $orders)->count();
        $total = round((float) (clone $orders)->sum('total_value'), 2);
        $methods = [];
        foreach ((clone $orders)->pluck('payment_details') as $raw) {
            foreach ((array) json_decode((string) $raw, true) as $p) {
                $m = (string) ($p['method'] ?? 'other');
                $methods[$m] = round(($methods[$m] ?? 0) + (float) ($p['amount'] ?? 0), 2);
            }
        }
        arsort($methods);
        $top = DB::table('service_order_items as i')->joinSub((clone $orders)->select('id'), 'o', 'o.id', '=', 'i.service_order_id')
            ->whereNotNull('i.product_id')->groupBy('i.product_id', 'i.description')
            ->orderByDesc(DB::raw('sum(i.total)'))->limit(5)
            ->get(['i.description as name', DB::raw('sum(i.quantity) as quantity'), DB::raw('sum(i.total) as total')])
            ->map(fn ($r) => ['name' => $r->name, 'quantity' => (float) $r->quantity, 'total' => round((float) $r->total, 2)])->all();

        return ['count' => $count, 'total' => $total, 'average' => $count ? round($total / $count, 2) : 0.0, 'top' => $top,
            'methods' => array_map(fn ($k, $v) => ['method' => $k, 'label' => PdvService::methodLabel($k), 'total' => $v], array_keys($methods), $methods)];
    }

    private function utc(CarbonImmutable $d): string
    {
        return $d->utc()->format('Y-m-d H:i:s');
    }
}
