<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Outbound\OutboundService;
use App\Services\Pdv\PdvService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Financeiro, parte 1: contas a pagar (com parcelas), contas fixas do mês, categorias de
 * receita e despesa e o aviso diário de vencimento no WhatsApp do dono. Ver docs/pdv/financeiro.md.
 */
class FinanceService
{
    public const DEFAULT_CATEGORIES = [
        'income' => ['Vendas', 'Serviços', 'Outras receitas'],
        'expense' => ['Fornecedores', 'Aluguel', 'Água e energia', 'Internet e telefone', 'Salários', 'Impostos', 'Outras despesas'],
    ];

    public const METHODS = ['pix', 'cash', 'boleto', 'transfer', 'debit', 'credit', 'other'];

    public function __construct(private readonly PdvService $pdv, private readonly LedgerService $ledger) {}

    // ---------- Categorias ----------

    public function categories(string $tenantId): array
    {
        if (! DB::table('finance_categories')->where('tenant_id', $tenantId)->exists()) {
            // A trava na linha da empresa evita que duas abas abertas criem as sugestões duas vezes.
            DB::transaction(function () use ($tenantId) {
                DB::table('tenants')->where('id', $tenantId)->lockForUpdate()->first();
                if (DB::table('finance_categories')->where('tenant_id', $tenantId)->exists()) {
                    return;
                }
                $now = $this->now();
                foreach (self::DEFAULT_CATEGORIES as $kind => $names) {
                    foreach ($names as $name) {
                        DB::table('finance_categories')->insert(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'name' => $name, 'kind' => $kind, 'is_active' => true, 'created_at' => $now, 'updated_at' => $now]);
                    }
                }
            });
        }

        return DB::table('finance_categories')->where('tenant_id', $tenantId)->orderBy('kind')->orderBy('name')->get()->map(fn ($r) => (array) $r)->all();
    }

    public function saveCategory(string $tenantId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 80);
        $kind = (string) ($in['kind'] ?? '');
        if ($name === '') {
            throw new InvalidArgumentException('Dê um nome para a categoria.');
        }
        if (! in_array($kind, ['income', 'expense'], true)) {
            throw new InvalidArgumentException('Escolha se a categoria é de receita ou de despesa.');
        }
        $row = ['name' => $name, 'kind' => $kind, 'color' => mb_substr((string) ($in['color'] ?? ''), 0, 20) ?: null,
            'is_active' => (bool) ($in['is_active'] ?? true), 'updated_at' => $this->now()];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            if (! DB::table('finance_categories')->where('tenant_id', $tenantId)->where('id', $id)->update($row)
                && ! DB::table('finance_categories')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
                throw new InvalidArgumentException('Categoria não encontrada.');
            }
        } else {
            $id = Schema::newId();
            DB::table('finance_categories')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'created_at' => $row['updated_at']]);
        }

        return (array) DB::table('finance_categories')->where('id', $id)->first();
    }

    /** Categoria em uso só é desativada, para não deixar lançamentos sem categoria. */
    public function deleteCategory(string $tenantId, string $id): string
    {
        $q = fn ($table) => DB::table($table)->where('tenant_id', $tenantId)->where('category_id', $id)->exists();
        if ($q('accounts_payable') || $q('accounts_receivable') || $q('finance_recurring') || $q('finance_transactions')) {
            DB::table('finance_categories')->where('tenant_id', $tenantId)->where('id', $id)->update(['is_active' => false, 'updated_at' => $this->now()]);

            return 'disabled';
        }
        DB::table('finance_categories')->where('tenant_id', $tenantId)->where('id', $id)->delete();

        return 'deleted';
    }

    /** Põe (ou tira) a categoria de receita numa conta a receber. */
    public function setReceivableCategory(string $tenantId, string $id, mixed $categoryId): bool
    {
        $cat = $this->category($tenantId, $categoryId, 'income');
        if (! DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
            throw new InvalidArgumentException('Conta a receber não encontrada.');
        }
        DB::table('accounts_receivable')->where('id', $id)->update(['category_id' => $cat]);

        return true;
    }

    // ---------- Centros de custo ----------

    public function costCenters(string $tenantId): array
    {
        return DB::table('finance_cost_centers')->where('tenant_id', $tenantId)->orderByDesc('is_active')->orderBy('name')->get()->map(fn ($r) => (array) $r)->all();
    }

    public function saveCostCenter(string $tenantId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 80);
        if ($name === '') {
            throw new InvalidArgumentException('Dê um nome para o centro de custo (ex.: Segurança do Trabalho, Loja, Filial Centro).');
        }
        $row = ['name' => $name, 'code' => mb_substr(trim((string) ($in['code'] ?? '')), 0, 20) ?: null, 'is_active' => (bool) ($in['is_active'] ?? true), 'updated_at' => $this->now()];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            if (! DB::table('finance_cost_centers')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
                throw new InvalidArgumentException('Centro de custo não encontrado.');
            }
            DB::table('finance_cost_centers')->where('id', $id)->update($row);
        } else {
            $id = Schema::newId();
            DB::table('finance_cost_centers')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'created_at' => $row['updated_at']]);
        }

        return (array) DB::table('finance_cost_centers')->where('id', $id)->first();
    }

    /** Centro de custo em uso só é desativado, para os relatórios antigos continuarem certos. */
    public function deleteCostCenter(string $tenantId, string $id): string
    {
        $q = fn ($table) => DB::table($table)->where('tenant_id', $tenantId)->where('cost_center_id', $id)->exists();
        if ($q('accounts_payable') || $q('accounts_receivable') || $q('finance_recurring') || $q('finance_transactions') || $q('sst_contracts')) {
            DB::table('finance_cost_centers')->where('tenant_id', $tenantId)->where('id', $id)->update(['is_active' => false, 'updated_at' => $this->now()]);

            return 'disabled';
        }
        DB::table('finance_cost_centers')->where('tenant_id', $tenantId)->where('id', $id)->delete();

        return 'deleted';
    }

    /** Põe (ou tira) o centro de custo numa conta a receber. */
    public function setReceivableCostCenter(string $tenantId, string $id, mixed $costCenterId): bool
    {
        $cc = $this->costCenter($tenantId, $costCenterId);
        if (! DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('id', $id)->update(['cost_center_id' => $cc])
            && ! DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
            throw new InvalidArgumentException('Conta a receber não encontrada.');
        }

        return true;
    }

    // ---------- Contas a pagar ----------

    public function payables(string $tenantId, array $f): array
    {
        $today = $this->today();
        $q = DB::table('accounts_payable as p')->leftJoin('finance_categories as c', 'c.id', '=', 'p.category_id')
            ->leftJoin('finance_cost_centers as cc', 'cc.id', '=', 'p.cost_center_id')
            ->where('p.tenant_id', $tenantId)->select('p.*', 'c.name as category_name', 'c.color as category_color', 'cc.name as cost_center_name');
        match ((string) ($f['status'] ?? 'open')) {
            'open' => $q->where('p.status', 'pending'),
            'late' => $q->where('p.status', 'pending')->where('p.due_date', '<', $today),
            'paid' => $q->where('p.status', 'paid'),
            'cancelled' => $q->where('p.status', 'cancelled'),
            default => null,
        };
        foreach (['from' => '>=', 'to' => '<='] as $k => $op) {
            if ($this->isDate($f[$k] ?? null)) {
                $q->where('p.due_date', $op, $f[$k]);
            }
        }
        if (! empty($f['category_id'])) {
            $q->where('p.category_id', (string) $f['category_id']);
        }
        if (! empty($f['cost_center_id'])) {
            $q->where('p.cost_center_id', (string) $f['cost_center_id']);
        }
        $search = trim((string) ($f['search'] ?? ''));
        if ($search !== '') {
            $q->where(fn ($w) => $w->where('p.description', 'like', "%{$search}%")->orWhere('p.supplier_name', 'like', "%{$search}%")->orWhere('p.document', 'like', "%{$search}%"));
        }
        $rows = $q->orderBy('p.due_date')->orderBy('p.installment_number')->limit(1000)->get()->map(function ($r) use ($today) {
            $r = (array) $r;
            $r['late'] = $r['status'] === 'pending' && $r['due_date'] < $today;

            return $r;
        })->all();

        $open = DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('status', 'pending');
        $month = substr($today, 0, 7);

        return ['payables' => $rows, 'totals' => [
            'open' => round((float) (clone $open)->sum('amount'), 2),
            'late' => round((float) (clone $open)->where('due_date', '<', $today)->sum('amount'), 2),
            'late_count' => (clone $open)->where('due_date', '<', $today)->count(),
            'today' => round((float) (clone $open)->where('due_date', $today)->sum('amount'), 2),
            'next7' => round((float) (clone $open)->whereBetween('due_date', [$today, CarbonImmutable::parse($today)->addDays(7)->toDateString()])->sum('amount'), 2),
            'paid_month' => round((float) DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('status', 'paid')
                ->where('paid_at', '>=', $month.'-01 00:00:00')->where('paid_at', '<', CarbonImmutable::parse($month.'-01')->addMonth()->format('Y-m-d 00:00:00'))->sum(DB::raw('coalesce(paid_amount, amount)')), 2),
        ]];
    }

    /** Cria a conta (em parcelas mensais, se pedir) ou edita uma conta em aberto. */
    public function savePayable(Viewer $viewer, string $tenantId, array $in): array
    {
        $description = mb_substr(trim((string) ($in['description'] ?? '')), 0, 200);
        $amount = round((float) ($in['amount'] ?? 0), 2);
        $due = (string) ($in['due_date'] ?? '');
        if ($description === '') {
            throw new InvalidArgumentException('Diga o que é a conta (ex.: aluguel, nota do fornecedor).');
        }
        if ($amount <= 0) {
            throw new InvalidArgumentException('O valor deve ser maior que zero.');
        }
        if (! $this->isDate($due)) {
            throw new InvalidArgumentException('Informe a data de vencimento.');
        }
        $base = ['description' => $description, 'supplier_name' => mb_substr(trim((string) ($in['supplier_name'] ?? '')), 0, 150) ?: null,
            'category_id' => $this->category($tenantId, $in['category_id'] ?? null, 'expense'),
            'cost_center_id' => $this->costCenter($tenantId, $in['cost_center_id'] ?? null),
            'document' => mb_substr(trim((string) ($in['document'] ?? '')), 0, 120) ?: null,
            'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 2000) ?: null, 'updated_at' => $this->now()];

        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            $row = DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('id', $id)->first();
            if (! $row) {
                throw new InvalidArgumentException('Conta não encontrada.');
            }
            if ($row->status !== 'pending') {
                throw new InvalidArgumentException('Só dá para editar conta em aberto. Desfaça o pagamento antes.');
            }
            DB::table('accounts_payable')->where('id', $id)->update($base + ['amount' => $amount, 'due_date' => $due]);

            return [$this->payable($id)];
        }

        $n = max(1, min(60, (int) ($in['installments'] ?? 1)));
        $part = floor($amount / $n * 100) / 100;
        $group = $n > 1 ? Schema::newId() : null;
        $first = CarbonImmutable::parse($due);
        $ids = [];
        for ($i = 1; $i <= $n; $i++) {
            $ids[] = $pid = Schema::newId();
            DB::table('accounts_payable')->insert($base + ['id' => $pid, 'tenant_id' => $tenantId, 'status' => 'pending', 'created_by' => $viewer->id,
                'amount' => $i === $n ? round($amount - $part * ($n - 1), 2) : $part, 'due_date' => $first->addMonthsNoOverflow($i - 1)->toDateString(),
                'installment_number' => $i, 'total_installments' => $n, 'group_id' => $group, 'created_at' => $base['updated_at']]);
        }

        return array_map(fn ($pid) => $this->payable($pid), $ids);
    }

    public function payPayable(string $tenantId, string $id, array $in): array
    {
        $row = $this->pending($tenantId, $id);
        $method = (string) ($in['payment_method'] ?? 'pix');
        $paid = isset($in['paid_amount']) && $in['paid_amount'] !== '' ? round((float) $in['paid_amount'], 2) : (float) $row->amount;
        if ($paid <= 0) {
            throw new InvalidArgumentException('O valor pago deve ser maior que zero.');
        }
        $date = $this->isDate($in['paid_date'] ?? null) ? $in['paid_date'] : $this->today();
        $account = (string) ($in['account_id'] ?? '');
        DB::transaction(function () use ($tenantId, $id, $row, $paid, $date, $method, $account) {
            DB::table('accounts_payable')->where('id', $id)->update(['status' => 'paid', 'paid_at' => $date.' 12:00:00', 'paid_amount' => $paid,
                'payment_method' => in_array($method, self::METHODS, true) ? $method : 'other', 'account_id' => $account ?: null, 'updated_at' => $this->now()]);
            // Com a conta escolhida, a saída entra no extrato dela (caixa e bancos).
            if ($account !== '') {
                $this->ledger->post($tenantId, $account, 'out', $paid, $row->description.($row->supplier_name ? " · {$row->supplier_name}" : ''), $date,
                    ['source' => 'payable', 'source_id' => $id, 'category_id' => $row->category_id, 'cost_center_id' => $row->cost_center_id]);
            }
        });

        return $this->payable($id);
    }

    public function cancelPayable(string $tenantId, string $id): array
    {
        $this->pending($tenantId, $id);
        DB::table('accounts_payable')->where('id', $id)->update(['status' => 'cancelled', 'updated_at' => $this->now()]);

        return $this->payable($id);
    }

    /** Desfaz o pagamento ou o cancelamento: a conta volta a ficar em aberto. */
    public function reopenPayable(string $tenantId, string $id): array
    {
        if (! DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('id', $id)->whereIn('status', ['paid', 'cancelled'])
            ->update(['status' => 'pending', 'paid_at' => null, 'paid_amount' => null, 'payment_method' => null, 'account_id' => null, 'updated_at' => $this->now()])) {
            throw new InvalidArgumentException('Conta não encontrada ou já está em aberto.');
        }
        $this->ledger->removeSource('payable', $id);

        return $this->payable($id);
    }

    // ---------- Contas fixas do mês ----------

    public function recurring(string $tenantId): array
    {
        return DB::table('finance_recurring as r')->leftJoin('finance_categories as c', 'c.id', '=', 'r.category_id')
            ->leftJoin('finance_cost_centers as cc', 'cc.id', '=', 'r.cost_center_id')
            ->where('r.tenant_id', $tenantId)->select('r.*', 'c.name as category_name', 'cc.name as cost_center_name')
            ->orderByDesc('r.is_active')->orderBy('r.day_of_month')->get()->map(fn ($r) => (array) $r)->all();
    }

    public function saveRecurring(string $tenantId, array $in): array
    {
        $description = mb_substr(trim((string) ($in['description'] ?? '')), 0, 200);
        $amount = round((float) ($in['amount'] ?? 0), 2);
        $day = (int) ($in['day_of_month'] ?? 0);
        if ($description === '') {
            throw new InvalidArgumentException('Diga o que é a conta fixa (ex.: aluguel).');
        }
        if ($amount <= 0) {
            throw new InvalidArgumentException('O valor deve ser maior que zero.');
        }
        if ($day < 1 || $day > 31) {
            throw new InvalidArgumentException('O dia do vencimento vai de 1 a 31.');
        }
        $row = ['description' => $description, 'supplier_name' => mb_substr(trim((string) ($in['supplier_name'] ?? '')), 0, 150) ?: null,
            'category_id' => $this->category($tenantId, $in['category_id'] ?? null, 'expense'), 'cost_center_id' => $this->costCenter($tenantId, $in['cost_center_id'] ?? null),
            'amount' => $amount, 'day_of_month' => $day,
            'is_active' => (bool) ($in['is_active'] ?? true), 'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 2000) ?: null, 'updated_at' => $this->now()];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            if (! DB::table('finance_recurring')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
                throw new InvalidArgumentException('Conta fixa não encontrada.');
            }
            DB::table('finance_recurring')->where('id', $id)->update($row);
        } else {
            $id = Schema::newId();
            DB::table('finance_recurring')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'created_at' => $row['updated_at']]);
        }
        $this->generate($tenantId);

        return (array) DB::table('finance_recurring')->where('id', $id)->first();
    }

    public function deleteRecurring(string $tenantId, string $id): bool
    {
        // As contas já geradas ficam; só para de gerar as próximas.
        return DB::table('finance_recurring')->where('tenant_id', $tenantId)->where('id', $id)->delete() > 0;
    }

    /**
     * Gera a conta do mês de cada conta fixa ativa. Conta fixa nova cujo dia já passou neste mês
     * começa no mês seguinte, para não aparecer atrasada uma conta que talvez já foi paga.
     */
    public function generate(string $tenantId, ?string $today = null): int
    {
        $today = CarbonImmutable::parse($today ?? $this->today());
        $month = $today->format('Y-m');
        $made = 0;
        foreach (DB::table('finance_recurring')->where('tenant_id', $tenantId)->where('is_active', true)
            ->where(fn ($w) => $w->whereNull('last_month')->orWhere('last_month', '<', $month))->get() as $r) {
            $due = $today->startOfMonth()->addDays(min((int) $r->day_of_month, $today->daysInMonth) - 1);
            if ($r->last_month === null && $due->lt($today->startOfDay())) {
                DB::table('finance_recurring')->where('id', $r->id)->update(['last_month' => $month]);

                continue;
            }
            $now = $this->now();
            $made += DB::table('accounts_payable')->insertOrIgnore(['id' => Schema::newId(), 'tenant_id' => $tenantId, 'description' => $r->description,
                'supplier_name' => $r->supplier_name, 'category_id' => $r->category_id, 'cost_center_id' => $r->cost_center_id, 'amount' => $r->amount, 'due_date' => $due->toDateString(),
                'status' => 'pending', 'recurring_id' => $r->id, 'notes' => $r->notes, 'created_at' => $now, 'updated_at' => $now]);
            DB::table('finance_recurring')->where('id', $r->id)->update(['last_month' => $month]);
        }

        return $made;
    }

    // ---------- Aviso de vencimento ----------

    public function settings(string $tenantId): array
    {
        $s = DB::table('finance_settings')->where('tenant_id', $tenantId)->first();

        return ['alert_whatsapp' => $s ? (bool) $s->alert_whatsapp : true, 'alert_days' => $s ? (int) $s->alert_days : 1,
            'pdv_cash_account_id' => $s->pdv_cash_account_id ?? null, 'pdv_bank_account_id' => $s->pdv_bank_account_id ?? null,
            'late_fee_percent' => (float) ($s->late_fee_percent ?? 0), 'late_interest_percent' => (float) ($s->late_interest_percent ?? 0),
            'assistant_whatsapp' => $s ? (bool) ($s->assistant_whatsapp ?? true) : true, 'daily_summary' => (bool) ($s->daily_summary ?? false),
            'daily_summary_hour' => (int) ($s->daily_summary_hour ?? 19)];
    }

    /** Grava só as chaves enviadas (o aviso e as contas do fechamento do PDV ficam em abas diferentes). */
    public function saveSettings(string $tenantId, array $in): array
    {
        $now = $this->now();
        $row = ['updated_at' => $now];
        if (array_key_exists('alert_whatsapp', $in)) {
            $row['alert_whatsapp'] = (bool) $in['alert_whatsapp'];
        }
        foreach (['assistant_whatsapp', 'daily_summary'] as $k) {
            if (array_key_exists($k, $in)) {
                $row[$k] = (bool) $in[$k];
            }
        }
        if (array_key_exists('daily_summary_hour', $in)) {
            $row['daily_summary_hour'] = max(8, min(20, (int) $in['daily_summary_hour']));
        }
        if (array_key_exists('alert_days', $in)) {
            $row['alert_days'] = max(0, min(15, (int) $in['alert_days']));
        }
        // Multa até 2% e juros até 1% ao mês são o teto do Código de Defesa do Consumidor; o sistema aceita até 10% para outros casos.
        foreach (['late_fee_percent', 'late_interest_percent'] as $k) {
            if (array_key_exists($k, $in)) {
                $row[$k] = round(max(0, min(10, (float) $in[$k])), 2);
            }
        }
        foreach (['pdv_cash_account_id', 'pdv_bank_account_id'] as $k) {
            if (array_key_exists($k, $in)) {
                $acc = (string) ($in[$k] ?? '');
                if ($acc !== '' && ! DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('id', $acc)->exists()) {
                    throw new InvalidArgumentException('Conta não encontrada.');
                }
                $row[$k] = $acc ?: null;
            }
        }
        DB::table('finance_settings')->updateOrInsert(['tenant_id' => $tenantId], $row);
        DB::table('finance_settings')->where('tenant_id', $tenantId)->whereNull('created_at')->update(['created_at' => $now]);

        return $this->settings($tenantId);
    }

    /** Monta o aviso das contas vencidas e das que vencem nos próximos dias; null quando não há nada. */
    public function alertText(string $tenantId, ?string $today = null): ?string
    {
        $today = $today ?? $this->today();
        $limit = CarbonImmutable::parse($today)->addDays($this->settings($tenantId)['alert_days'])->toDateString();
        $rows = DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('status', 'pending')->where('due_date', '<=', $limit)
            ->orderBy('due_date')->get(['description', 'supplier_name', 'amount', 'due_date']);
        if ($rows->isEmpty()) {
            return null;
        }
        $brl = fn ($v) => 'R$ '.number_format((float) $v, 2, ',', '.');
        $late = $rows->where('due_date', '<', $today);
        $lines = ['Contas a pagar da empresa:'];
        if ($late->isNotEmpty()) {
            $lines[] = '⚠️ '.$late->count().' vencida(s), total '.$brl($late->sum('amount'));
        }
        foreach ($rows->take(10) as $r) {
            $when = $r->due_date < $today ? 'venceu '.date('d/m', strtotime($r->due_date)) : ($r->due_date === $today ? 'vence hoje' : 'vence '.date('d/m', strtotime($r->due_date)));
            $lines[] = '• '.$r->description.($r->supplier_name ? " ({$r->supplier_name})" : '').': '.$brl($r->amount).", {$when}";
        }
        if ($rows->count() > 10) {
            $lines[] = '… e mais '.($rows->count() - 10).'.';
        }
        $lines[] = 'Total: '.$brl($rows->sum('amount')).'. Veja em '.rtrim((string) config('app.url'), '/').'/financeiro';

        return implode("\n", $lines);
    }

    /** Manda o aviso uma vez por dia para os administradores da empresa que têm telefone no perfil. */
    public function sendAlert(string $tenantId, ?string $today = null): int
    {
        $today = $today ?? $this->today();
        $s = DB::table('finance_settings')->where('tenant_id', $tenantId)->first();
        if (($s && ! $s->alert_whatsapp) || ($s && $s->last_alert_date === $today)) {
            return 0;
        }
        $text = $this->alertText($tenantId, $today);
        if ($text === null) {
            return 0;
        }
        DB::table('finance_settings')->updateOrInsert(['tenant_id' => $tenantId], ['last_alert_date' => $today, 'updated_at' => $this->now()]);
        $admins = DB::table('user_roles')->where('tenant_id', $tenantId)->where('role', 'tenant_admin')->pluck('user_id')->all();
        $sent = 0;
        foreach (DB::table('profiles')->whereIn('id', $admins)->get(['full_name', 'phone']) as $p) {
            $phone = preg_replace('/\D/', '', (string) $p->phone);
            if (strlen($phone) < 10) {
                continue;
            }
            try {
                $contact = app(OutboundService::class)->contact($tenantId, $phone, $p->full_name ?: null);
                $sent += $this->pdv->notifyContact($tenantId, (string) $contact['id'], $text) ? 1 : 0;
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return $sent;
    }

    /** Rotina diária: gera as contas fixas do mês e manda o aviso de vencimento. */
    public function daily(?string $today = null): array
    {
        $tenants = DB::table('finance_recurring')->where('is_active', true)->distinct()->pluck('tenant_id')
            ->merge(DB::table('accounts_payable')->where('status', 'pending')->distinct()->pluck('tenant_id'))->unique();
        $out = ['tenants' => 0, 'generated' => 0, 'alerts' => 0];
        foreach ($tenants as $t) {
            $out['tenants']++;
            $out['generated'] += $this->generate($t, $today);
            $out['alerts'] += $this->sendAlert($t, $today);
        }

        return $out;
    }

    // ---------- Apoio ----------

    private function payable(string $id): array
    {
        $r = (array) DB::table('accounts_payable as p')->leftJoin('finance_categories as c', 'c.id', '=', 'p.category_id')
            ->where('p.id', $id)->select('p.*', 'c.name as category_name', 'c.color as category_color')->first();
        $r['late'] = $r['status'] === 'pending' && $r['due_date'] < $this->today();

        return $r;
    }

    private function pending(string $tenantId, string $id): object
    {
        $row = DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $row) {
            throw new InvalidArgumentException('Conta não encontrada.');
        }
        if ($row->status !== 'pending') {
            throw new InvalidArgumentException('Esta conta não está em aberto.');
        }

        return $row;
    }

    public function costCenter(string $tenantId, mixed $id): ?string
    {
        if (empty($id)) {
            return null;
        }
        if (! DB::table('finance_cost_centers')->where('tenant_id', $tenantId)->where('id', (string) $id)->exists()) {
            throw new InvalidArgumentException('Centro de custo não encontrado.');
        }

        return (string) $id;
    }

    private function category(string $tenantId, mixed $id, string $kind): ?string
    {
        if (empty($id)) {
            return null;
        }
        if (! DB::table('finance_categories')->where('tenant_id', $tenantId)->where('id', (string) $id)->where('kind', $kind)->exists()) {
            throw new InvalidArgumentException($kind === 'expense' ? 'Escolha uma categoria de despesa.' : 'Escolha uma categoria de receita.');
        }

        return (string) $id;
    }

    private function isDate(mixed $v): bool
    {
        return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) !== false;
    }

    private function today(): string
    {
        return now((string) config('app.business_timezone', 'America/Sao_Paulo'))->toDateString();
    }

    private function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s');
    }
}
