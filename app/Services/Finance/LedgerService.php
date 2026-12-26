<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use App\Data\Schema;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Financeiro, parte 2: caixa e bancos. Cada conta financeira tem saldo inicial e um extrato
 * (finance_transactions); o saldo é o inicial mais as entradas menos as saídas.
 * Lançamentos automáticos: pagamento de conta a pagar (source payable) e fechamento do caixa do PDV (pdv_close).
 */
class LedgerService
{
    /** Formas do PDV que caem na conta do banco no fechamento; dinheiro vai para a conta da gaveta. Crediário, carnê, boleto e crédito da loja viram contas a receber, não dinheiro recebido. */
    public const PDV_BANK_METHODS = ['pix_gateway', 'pix_manual', 'credit_card', 'credit_installments', 'debit_card', 'transfer'];

    public function accounts(string $tenantId): array
    {
        $sums = DB::table('finance_transactions')->where('tenant_id', $tenantId)->groupBy('account_id')
            ->selectRaw("account_id, sum(case when direction = 'in' then amount else -amount end) as net")->pluck('net', 'account_id');

        return DB::table('finance_accounts')->where('tenant_id', $tenantId)->orderByDesc('is_active')->orderByDesc('is_default')->orderBy('name')->get()
            ->map(function ($a) use ($sums) {
                $a = (array) $a;
                $a['balance'] = round((float) $a['opening_balance'] + (float) ($sums[$a['id']] ?? 0), 2);

                return $a;
            })->all();
    }

    public function saveAccount(string $tenantId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 80);
        if ($name === '') {
            throw new InvalidArgumentException('Dê um nome para a conta (ex.: Gaveta da loja, Banco).');
        }
        $kind = in_array($in['kind'] ?? '', ['cash', 'bank', 'other'], true) ? $in['kind'] : 'bank';
        $row = ['name' => $name, 'kind' => $kind, 'opening_balance' => round((float) ($in['opening_balance'] ?? 0), 2),
            'is_active' => (bool) ($in['is_active'] ?? true), 'updated_at' => $this->now()];
        $id = (string) ($in['id'] ?? '');
        DB::transaction(function () use ($tenantId, $in, $row, &$id) {
            if ($id !== '') {
                if (! DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
                    throw new InvalidArgumentException('Conta não encontrada.');
                }
                DB::table('finance_accounts')->where('id', $id)->update($row);
            } else {
                $id = Schema::newId();
                DB::table('finance_accounts')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'created_at' => $row['updated_at']]);
            }
            // A conta padrão é a sugerida ao pagar uma conta; a primeira criada já vira padrão.
            $hasDefault = DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('is_default', true)->where('id', '!=', $id)->exists();
            if (! empty($in['is_default']) || ! $hasDefault) {
                DB::table('finance_accounts')->where('tenant_id', $tenantId)->update(['is_default' => false]);
                DB::table('finance_accounts')->where('id', $id)->update(['is_default' => true]);
            }
        });

        return collect($this->accounts($tenantId))->firstWhere('id', $id);
    }

    /** Conta com lançamentos só é desativada, para o extrato continuar fechando. */
    public function deleteAccount(string $tenantId, string $id): string
    {
        // Com lançamentos ou extrato importado, só desativa: apagar levaria junto o histórico e a conciliação.
        if (DB::table('finance_transactions')->where('account_id', $id)->exists() || DB::table('finance_bank_lines')->where('account_id', $id)->exists()) {
            DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('id', $id)->update(['is_active' => false, 'is_default' => false, 'updated_at' => $this->now()]);

            return 'disabled';
        }
        DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('id', $id)->delete();

        return 'deleted';
    }

    /** Extrato da conta no período, com o saldo antes do período e o saldo a cada linha. */
    public function statement(string $tenantId, string $accountId, ?string $from, ?string $to): array
    {
        $acc = $this->account($tenantId, $accountId);
        $from = $this->isDate($from) ? $from : now((string) config('app.business_timezone', 'America/Sao_Paulo'))->startOfMonth()->toDateString();
        $to = $this->isDate($to) ? $to : '9999-12-31';
        $net = "sum(case when direction = 'in' then amount else -amount end)";
        $before = (float) $acc->opening_balance + (float) DB::table('finance_transactions')->where('account_id', $accountId)->where('date', '<', $from)->value(DB::raw($net));
        // O saldo final soma o período inteiro, mesmo quando a lista abaixo é cortada em 2000 linhas.
        $closing = $before + (float) DB::table('finance_transactions')->where('account_id', $accountId)->whereBetween('date', [$from, $to])->value(DB::raw($net));
        $running = $before;
        $rows = DB::table('finance_transactions as t')->leftJoin('finance_categories as c', 'c.id', '=', 't.category_id')
            ->where('t.account_id', $accountId)->whereBetween('t.date', [$from, $to])
            ->orderBy('t.date')->orderBy('t.created_at')->limit(2000)->get(['t.*', 'c.name as category_name'])
            ->map(function ($r) use (&$running) {
                $r = (array) $r;
                $running += $r['direction'] === 'in' ? (float) $r['amount'] : -(float) $r['amount'];
                $r['balance'] = round($running, 2);

                return $r;
            })->all();

        return ['account' => (array) $acc, 'from' => $from, 'opening' => round($before, 2), 'closing' => round($closing, 2), 'transactions' => $rows];
    }

    /** Lançamento manual de entrada ou saída. */
    public function addManual(string $tenantId, ?string $userId, array $in): array
    {
        $direction = in_array($in['direction'] ?? '', ['in', 'out'], true) ? $in['direction'] : throw new InvalidArgumentException('Escolha se é entrada ou saída.');
        $category = ! empty($in['category_id']) ? (string) $in['category_id'] : null;
        if ($category && ! DB::table('finance_categories')->where('tenant_id', $tenantId)->where('id', $category)
            ->where('kind', $direction === 'in' ? 'income' : 'expense')->exists()) {
            throw new InvalidArgumentException($direction === 'in' ? 'Escolha uma categoria de receita.' : 'Escolha uma categoria de despesa.');
        }
        $center = ! empty($in['cost_center_id']) ? (string) $in['cost_center_id'] : null;
        if ($center && ! DB::table('finance_cost_centers')->where('tenant_id', $tenantId)->where('id', $center)->exists()) {
            throw new InvalidArgumentException('Centro de custo não encontrado.');
        }
        $id = $this->post($tenantId, (string) ($in['account_id'] ?? ''), $direction, (float) ($in['amount'] ?? 0), (string) ($in['description'] ?? ''),
            $in['date'] ?? null, ['category_id' => $category, 'cost_center_id' => $center, 'created_by' => $userId]);

        return (array) DB::table('finance_transactions')->where('id', $id)->first();
    }

    /** Transferência entre duas contas: uma saída e uma entrada ligadas pelo mesmo grupo. */
    public function transfer(string $tenantId, ?string $userId, array $in): bool
    {
        $from = (string) ($in['from_account_id'] ?? '');
        $to = (string) ($in['to_account_id'] ?? '');
        if ($from === $to) {
            throw new InvalidArgumentException('Escolha duas contas diferentes.');
        }
        $names = DB::table('finance_accounts')->where('tenant_id', $tenantId)->whereIn('id', [$from, $to])->pluck('name', 'id');
        if (count($names) !== 2) {
            throw new InvalidArgumentException('Conta não encontrada.');
        }
        $note = trim((string) ($in['description'] ?? ''));
        $group = Schema::newId();
        DB::transaction(function () use ($tenantId, $userId, $in, $from, $to, $names, $note, $group) {
            $extra = ['source' => 'transfer', 'transfer_group' => $group, 'created_by' => $userId];
            $this->post($tenantId, $from, 'out', (float) ($in['amount'] ?? 0), 'Transferência para '.$names[$to].($note ? " · {$note}" : ''), $in['date'] ?? null, $extra);
            $this->post($tenantId, $to, 'in', (float) ($in['amount'] ?? 0), 'Transferência de '.$names[$from].($note ? " · {$note}" : ''), $in['date'] ?? null, $extra);
        });

        return true;
    }

    /** Apaga um lançamento manual ou uma transferência (as duas pontas). Os automáticos se desfazem na origem. */
    public function deleteTransaction(string $tenantId, string $id): bool
    {
        $t = DB::table('finance_transactions')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $t) {
            throw new InvalidArgumentException('Lançamento não encontrado.');
        }
        if (! in_array($t->source, ['manual', 'transfer'], true)) {
            throw new InvalidArgumentException($t->source === 'payable'
                ? 'Este lançamento veio do pagamento de uma conta: desfaça o pagamento em A pagar.'
                : 'Este lançamento veio do fechamento do caixa: reabra o caixa no PDV para desfazer.');
        }
        $t->transfer_group
            ? DB::table('finance_transactions')->where('tenant_id', $tenantId)->where('transfer_group', $t->transfer_group)->delete()
            : DB::table('finance_transactions')->where('id', $id)->delete();

        return true;
    }

    /** Grava um lançamento e devolve o id. */
    public function post(string $tenantId, string $accountId, string $direction, float $amount, string $description, ?string $date, array $extra = []): string
    {
        $acc = $this->account($tenantId, $accountId);
        if (! $acc->is_active) {
            throw new InvalidArgumentException('Esta conta está desativada.');
        }
        $amount = round($amount, 2);
        if ($amount <= 0) {
            throw new InvalidArgumentException('O valor deve ser maior que zero.');
        }
        $description = mb_substr(trim($description), 0, 200);
        if ($description === '') {
            throw new InvalidArgumentException('Escreva uma descrição para o lançamento.');
        }
        $id = Schema::newId();
        $now = $this->now();
        DB::table('finance_transactions')->insert(array_merge(['source' => 'manual', 'category_id' => null, 'source_id' => null, 'transfer_group' => null, 'created_by' => null], $extra, [
            'id' => $id, 'tenant_id' => $tenantId, 'account_id' => $accountId, 'direction' => $direction, 'amount' => $amount, 'description' => $description,
            'date' => $this->isDate($date) ? $date : now((string) config('app.business_timezone', 'America/Sao_Paulo'))->toDateString(),
            'created_at' => $now, 'updated_at' => $now,
        ]));

        return $id;
    }

    public function removeSource(string $source, string $sourceId): void
    {
        DB::table('finance_transactions')->where('source', $source)->where('source_id', $sourceId)->delete();
    }

    /**
     * Fechamento do caixa do PDV: o dinheiro das vendas entra na conta da gaveta e o resto
     * (Pix, cartões, transferência) na conta do banco, se a empresa escolheu as contas.
     * Devoluções em dinheiro e estornos aprovados no cartão saem como lançamentos próprios.
     * A taxa da maquininha (finance_card_fees) sai da conta do banco num lançamento à parte.
     */
    public function postRegisterClose(string $registerId, array $summary): void
    {
        $reg = $summary['register'];
        $s = DB::table('finance_settings')->where('tenant_id', $reg['tenant_id'])->first();
        if (! $s || (! $s->pdv_cash_account_id && ! $s->pdv_bank_account_id)) {
            return;
        }
        $this->removeSource('pdv_close', $registerId);
        $by = (array) ($summary['by_method'] ?? []);
        $date = ! empty($reg['closed_at']) ? CarbonImmutable::parse($reg['closed_at'], 'UTC')->setTimezone((string) config('app.business_timezone', 'America/Sao_Paulo'))->toDateString() : null;
        $store = DB::table('stores')->where('id', $reg['store_id'] ?? '')->value('name');
        $label = 'Fechamento do caixa'.($store ? " · {$store}" : '');
        $lines = [
            [$s->pdv_cash_account_id, 'in', round((float) ($by['cash'] ?? 0), 2), $label.' (dinheiro)'],
            [$s->pdv_cash_account_id, 'out', round((float) ($summary['refunds_cash'] ?? 0), 2), $label.' (devoluções em dinheiro)'],
            [$s->pdv_bank_account_id, 'in', round(array_sum(array_intersect_key($by, array_flip(self::PDV_BANK_METHODS))), 2), $label.' (Pix, cartões e transferências)'],
            [$s->pdv_bank_account_id, 'out', round((float) ($summary['tef']['refunds'] ?? 0), 2), $label.' (estornos no cartão)'],
            [$s->pdv_bank_account_id, 'out', $s->pdv_bank_account_id ? $this->registerCardFees($reg['tenant_id'], $registerId) : 0.0, 'Taxa da maquininha'.($store ? " · {$store}" : '')],
        ];
        foreach ($lines as [$account, $direction, $amount, $text]) {
            if ($account && $amount > 0 && DB::table('finance_accounts')->where('id', $account)->where('is_active', true)->exists()) {
                $this->post($reg['tenant_id'], $account, $direction, $amount, $text, $date, ['source' => 'pdv_close', 'source_id' => $registerId]);
            }
        }
    }

    // ---------- Taxa da maquininha ----------

    public function cardFees(string $tenantId): array
    {
        return DB::table('finance_card_fees')->where('tenant_id', $tenantId)->orderBy('method')->orderByRaw('brand is null desc')->orderBy('brand')
            ->orderBy('installments_from')->get()->map(fn ($r) => (array) $r)->all();
    }

    /** Troca a tabela inteira de taxas pela enviada. */
    public function saveCardFees(string $tenantId, array $rows): array
    {
        $clean = [];
        foreach (array_values(array_filter($rows, 'is_array')) as $i => $r) {
            $method = in_array($r['method'] ?? '', ['credit', 'debit'], true) ? $r['method'] : throw new InvalidArgumentException('Linha '.($i + 1).': escolha crédito ou débito.');
            $from = max(1, min(48, (int) ($r['installments_from'] ?? 1)));
            $to = $method === 'debit' ? 1 : max($from, min(48, (int) ($r['installments_to'] ?? $from)));
            $percent = round((float) ($r['percent'] ?? 0), 2);
            $fixed = round((float) ($r['fixed_amount'] ?? 0), 2);
            if ($percent < 0 || $percent > 30 || $fixed < 0) {
                throw new InvalidArgumentException('Linha '.($i + 1).': a taxa vai de 0% a 30%.');
            }
            $brand = mb_strtolower(trim((string) ($r['brand'] ?? '')));
            $clean[] = ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'method' => $method, 'brand' => $brand !== '' && $brand !== 'all' ? mb_substr($brand, 0, 40) : null,
                'installments_from' => $method === 'debit' ? 1 : $from, 'installments_to' => $to, 'percent' => $percent, 'fixed_amount' => $fixed,
                'created_at' => $this->now(), 'updated_at' => $this->now()];
        }
        DB::transaction(function () use ($tenantId, $clean) {
            DB::table('finance_card_fees')->where('tenant_id', $tenantId)->delete();
            if ($clean) {
                DB::table('finance_card_fees')->insert($clean);
            }
        });

        return $this->cardFees($tenantId);
    }

    /** Taxa de um pagamento: a linha da bandeira vence a de "todas"; sem linha, zero. */
    public function cardFee(string $tenantId, string $method, ?string $brand, int $installments, float $amount, ?array $table = null): float
    {
        $kind = $method === 'debit_card' ? 'debit' : 'credit';
        $brand = $brand ? mb_strtolower(trim($brand)) : null;
        $rows = collect($table ?? $this->cardFees($tenantId))->where('method', $kind)
            ->filter(fn ($r) => $installments >= (int) $r['installments_from'] && $installments <= (int) $r['installments_to']);
        $row = ($brand ? $rows->firstWhere('brand', $brand) : null) ?? $rows->firstWhere('brand', null);

        return $row ? round($amount * (float) $row['percent'] / 100 + (float) $row['fixed_amount'], 2) : 0.0;
    }

    /** Soma das taxas dos pagamentos com cartão das vendas do caixa. */
    public function registerCardFees(string $tenantId, string $registerId): float
    {
        $table = $this->cardFees($tenantId);
        if (! $table) {
            return 0.0;
        }
        $total = 0.0;
        foreach (DB::table('service_orders')->where('cash_register_id', $registerId)->where('status', '!=', 'cancelled')->pluck('payment_details') as $raw) {
            foreach ((array) json_decode((string) $raw, true) as $p) {
                if (in_array($p['method'] ?? '', ['credit_card', 'credit_installments', 'debit_card'], true)) {
                    $total += $this->cardFee($tenantId, $p['method'], $p['tef_brand'] ?? null, (int) ($p['installments'] ?? 1), (float) ($p['amount'] ?? 0), $table);
                }
            }
        }

        return round($total, 2);
    }

    private function account(string $tenantId, string $id): object
    {
        $acc = $id !== '' ? DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('id', $id)->first() : null;
        if (! $acc) {
            throw new InvalidArgumentException('Escolha a conta (caixa ou banco).');
        }

        return $acc;
    }

    private function isDate(mixed $v): bool
    {
        return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) !== false;
    }

    private function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s');
    }
}
