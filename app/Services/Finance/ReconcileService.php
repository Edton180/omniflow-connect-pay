<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Finance;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Conciliação bancária. O extrato do banco chega em OFX (o formato que todo banco exporta); cada
 * linha vira um registro e é ligada a um lançamento do Caixa e bancos: um que já existe (mesmo valor
 * e data perto), o pagamento de uma conta a pagar em aberto, ou um lançamento novo criado da linha.
 */
class ReconcileService
{
    private const DAYS = 5;

    public function __construct(private readonly LedgerService $ledger, private readonly FinanceService $finance) {}

    /** Lê o OFX e guarda as linhas novas; repetidas (mesmo FITID) são ignoradas. Já concilia o que bate certinho. */
    public function import(string $tenantId, string $accountId, string $content, ?string $userId): array
    {
        $this->account($tenantId, $accountId);
        $parsed = self::parseOfx($content);
        if (! $parsed) {
            throw new InvalidArgumentException('Não achei lançamentos no arquivo. Exporte o extrato do banco no formato OFX.');
        }
        $added = 0;
        $auto = 0;
        DB::transaction(function () use ($tenantId, $accountId, $parsed, $userId, &$added, &$auto) {
            $known = DB::table('finance_bank_lines')->where('account_id', $accountId)->whereIn('fitid', array_column($parsed, 'fitid'))->pluck('fitid')->flip();
            foreach ($parsed as $l) {
                if (isset($known[$l['fitid']])) {
                    continue;
                }
                $known[$l['fitid']] = true;
                $id = Schema::newId();
                DB::table('finance_bank_lines')->insert(['id' => $id, 'tenant_id' => $tenantId, 'account_id' => $accountId, 'fitid' => $l['fitid'], 'date' => $l['date'],
                    'amount' => $l['amount'], 'description' => $l['description'], 'status' => 'pending', 'created_at' => now()->utc(), 'updated_at' => now()->utc()]);
                $added++;
                // Mesmo valor, mesma data e um só candidato: concilia sozinho.
                $same = array_values(array_filter($this->candidates($accountId, $l['amount'], $l['date']), fn ($c) => $c['date'] === $l['date']));
                if (count($same) === 1) {
                    $this->link($id, $same[0]['id'], false, $userId);
                    $auto++;
                }
            }
        });

        return ['read' => count($parsed), 'added' => $added, 'duplicates' => count($parsed) - $added, 'auto_matched' => $auto];
    }

    /** Linhas do extrato. As pendentes vêm com sugestões: lançamentos e contas a pagar com o mesmo valor. */
    public function lines(string $tenantId, string $accountId, string $status = 'pending', ?string $from = null, ?string $to = null): array
    {
        $this->account($tenantId, $accountId);
        // Lançamento apagado no Caixa e bancos: a linha do banco volta a ficar pendente.
        DB::table('finance_bank_lines')->where('account_id', $accountId)->where('status', 'matched')
            ->whereNotExists(fn ($q) => $q->from('finance_transactions as t')->whereColumn('t.id', 'finance_bank_lines.transaction_id'))
            ->update(['status' => 'pending', 'transaction_id' => null, 'created_here' => false, 'reconciled_by' => null, 'reconciled_at' => null]);
        $rows = DB::table('finance_bank_lines as l')->leftJoin('finance_transactions as t', 't.id', '=', 'l.transaction_id')
            ->where('l.account_id', $accountId)
            ->when(in_array($status, ['pending', 'matched', 'ignored'], true), fn ($q) => $q->where('l.status', $status))
            ->when($from, fn ($q) => $q->where('l.date', '>=', $from))->when($to, fn ($q) => $q->where('l.date', '<=', $to))
            ->orderBy('l.date')->orderBy('l.created_at')->limit(1000)
            ->get(['l.*', 't.description as transaction_description', 't.date as transaction_date'])->map(fn ($r) => (array) $r)->all();
        foreach ($rows as &$r) {
            if ($r['status'] === 'pending') {
                $r['suggestions'] = $this->candidates($accountId, (float) $r['amount'], (string) $r['date']);
                $r['payables'] = (float) $r['amount'] < 0 ? $this->payables($tenantId, -(float) $r['amount'], (string) $r['date']) : [];
            }
        }
        $count = fn ($s) => DB::table('finance_bank_lines')->where('account_id', $accountId)->where('status', $s)->count();
        // Lançamentos do sistema no período que ainda não têm linha do banco: podem faltar no extrato.
        $first = DB::table('finance_bank_lines')->where('account_id', $accountId)->min('date');
        $last = DB::table('finance_bank_lines')->where('account_id', $accountId)->max('date');
        $missing = $first ? DB::table('finance_transactions as t')->where('t.account_id', $accountId)->whereBetween('t.date', [$from ?: $first, $to ?: $last])
            ->whereNotExists(fn ($q) => $q->from('finance_bank_lines as l')->whereColumn('l.transaction_id', 't.id'))
            ->orderBy('t.date')->limit(200)->get(['t.id', 't.date', 't.direction', 't.amount', 't.description'])->map(fn ($r) => (array) $r)->all() : [];

        return ['lines' => $rows, 'pending' => $count('pending'), 'matched' => $count('matched'), 'ignored' => $count('ignored'), 'not_in_bank' => $missing];
    }

    /** Liga a linha a um lançamento que já existe. */
    public function match(string $tenantId, string $lineId, string $transactionId, ?string $userId): array
    {
        $line = $this->line($tenantId, $lineId, 'pending');
        $t = DB::table('finance_transactions')->where('id', $transactionId)->where('account_id', $line->account_id)->first();
        if (! $t) {
            throw new InvalidArgumentException('Lançamento não encontrado nesta conta.');
        }
        if (abs(($t->direction === 'in' ? 1 : -1) * (float) $t->amount - (float) $line->amount) > 0.004) {
            throw new InvalidArgumentException('O valor do lançamento é diferente do valor do banco.');
        }
        if (DB::table('finance_bank_lines')->where('transaction_id', $transactionId)->exists()) {
            throw new InvalidArgumentException('Este lançamento já está ligado a outra linha do banco.');
        }
        $this->link($lineId, $transactionId, false, $userId);

        return $this->get($lineId);
    }

    /** Cria o lançamento a partir da linha do banco (tarifa, rendimento, Pix recebido…). */
    public function create(string $tenantId, string $lineId, ?string $userId, array $in): array
    {
        $line = $this->line($tenantId, $lineId, 'pending');
        $amount = (float) $line->amount;
        DB::transaction(function () use ($tenantId, $line, $amount, $userId, $in) {
            $t = $this->ledger->addManual($tenantId, $userId, ['account_id' => $line->account_id, 'direction' => $amount >= 0 ? 'in' : 'out', 'amount' => abs($amount),
                'description' => trim((string) ($in['description'] ?? '')) ?: $line->description, 'date' => $line->date, 'category_id' => $in['category_id'] ?? null]);
            DB::table('finance_transactions')->where('id', $t['id'])->update(['source' => 'bank']);
            $this->link($line->id, $t['id'], true, $userId);
        });

        return $this->get($lineId);
    }

    /** Dá baixa numa conta a pagar em aberto com a data e o valor do banco, e liga a saída à linha. */
    public function payPayable(string $tenantId, string $lineId, string $payableId, ?string $userId): array
    {
        $line = $this->line($tenantId, $lineId, 'pending');
        if ((float) $line->amount >= 0) {
            throw new InvalidArgumentException('Só uma saída do banco paga uma conta.');
        }
        DB::transaction(function () use ($tenantId, $line, $payableId, $userId) {
            $this->finance->payPayable($tenantId, $payableId, ['paid_amount' => -(float) $line->amount, 'paid_date' => $line->date, 'account_id' => $line->account_id,
                'payment_method' => 'transfer']);
            $tid = DB::table('finance_transactions')->where('source', 'payable')->where('source_id', $payableId)->orderByDesc('created_at')->value('id');
            $this->link($line->id, $tid, true, $userId);
        });

        return $this->get($lineId);
    }

    public function ignore(string $tenantId, string $lineId, ?string $userId): array
    {
        $this->line($tenantId, $lineId, 'pending');
        DB::table('finance_bank_lines')->where('id', $lineId)->update(['status' => 'ignored', 'reconciled_by' => $userId, 'reconciled_at' => now()->utc(), 'updated_at' => now()->utc()]);

        return $this->get($lineId);
    }

    /** Volta a linha para pendente. Lançamento criado da linha é apagado (conta a pagar volta a ficar em aberto). */
    public function undo(string $tenantId, string $lineId): array
    {
        $line = $this->line($tenantId, $lineId);
        DB::transaction(function () use ($tenantId, $line) {
            if ($line->created_here && $line->transaction_id) {
                $t = DB::table('finance_transactions')->where('id', $line->transaction_id)->first();
                if ($t?->source === 'payable') {
                    $this->finance->reopenPayable($tenantId, (string) $t->source_id);
                }
                DB::table('finance_transactions')->where('id', $line->transaction_id)->delete();
            }
            DB::table('finance_bank_lines')->where('id', $line->id)->update(['status' => 'pending', 'transaction_id' => null, 'created_here' => false,
                'reconciled_by' => null, 'reconciled_at' => null, 'updated_at' => now()->utc()]);
        });

        return $this->get($lineId);
    }

    /** Apaga as linhas pendentes de um extrato importado por engano. As conciliadas ficam. */
    public function clearPending(string $tenantId, string $accountId): int
    {
        $this->account($tenantId, $accountId);

        return DB::table('finance_bank_lines')->where('account_id', $accountId)->where('status', 'pending')->delete();
    }

    /**
     * OFX 1.x (SGML, sem fechar as tags) ou 2.x (XML). Devolve [fitid, date Y-m-d, amount, description].
     *
     * @return array<int, array{fitid:string, date:string, amount:float, description:string}>
     */
    public static function parseOfx(string $content): array
    {
        if (! mb_check_encoding($content, 'UTF-8')) {
            $content = mb_convert_encoding($content, 'UTF-8', 'Windows-1252');
        }
        preg_match_all('#<STMTTRN>(.*?)(?=</STMTTRN>|<STMTTRN>|</BANKTRANLIST>)#is', $content, $m);
        $out = [];
        foreach ($m[1] as $block) {
            $tag = function (string $name) use ($block): ?string {
                return preg_match('#<'.$name.'>\s*([^<\r\n]*)#i', $block, $x) ? trim(html_entity_decode($x[1], ENT_QUOTES | ENT_XML1, 'UTF-8')) : null;
            };
            $date = $tag('DTPOSTED');
            $amount = $tag('TRNAMT');
            if (! $date || $amount === null || ! preg_match('#^(\d{4})(\d{2})(\d{2})#', $date, $d) || ! checkdate((int) $d[2], (int) $d[3], (int) $d[1])) {
                continue;
            }
            $amount = str_contains($amount, ',') ? str_replace(['.', ','], ['', '.'], $amount) : $amount;
            if (! is_numeric($amount) || (float) $amount == 0.0) {
                continue;
            }
            $date = "$d[1]-$d[2]-$d[3]";
            $amount = round((float) $amount, 2);
            $desc = trim(implode(' · ', array_unique(array_filter([$tag('NAME'), $tag('MEMO')])))) ?: ($amount > 0 ? 'Entrada' : 'Saída');
            $fitid = $tag('FITID') ?: 'h'.substr(sha1($date.'|'.$amount.'|'.$desc.'|'.count($out)), 0, 30);
            $out[] = ['fitid' => mb_substr($fitid, 0, 120), 'date' => $date, 'amount' => $amount, 'description' => mb_substr(preg_replace('/\s+/', ' ', $desc), 0, 200)];
        }

        return $out;
    }

    // ------------------------------------------------------------------ apoio

    /** Lançamentos da conta, sem linha do banco, com o mesmo valor e sentido, até 5 dias de diferença. */
    private function candidates(string $accountId, float $amount, string $date): array
    {
        $around = fn (int $days) => date('Y-m-d', strtotime($date.' '.($days >= 0 ? '+' : '').$days.' days'));

        return DB::table('finance_transactions as t')->where('t.account_id', $accountId)
            ->where('t.direction', $amount >= 0 ? 'in' : 'out')->where('t.amount', round(abs($amount), 2))
            ->whereBetween('t.date', [$around(-self::DAYS), $around(self::DAYS)])
            ->whereNotExists(fn ($q) => $q->from('finance_bank_lines as l')->whereColumn('l.transaction_id', 't.id'))
            ->orderByRaw('abs(datediff(t.date, ?))', [$date])->limit(5)
            ->get(['t.id', 't.date', 't.description', 't.amount', 't.direction'])->map(fn ($r) => ['date' => substr((string) $r->date, 0, 10)] + (array) $r)->all();
    }

    private function payables(string $tenantId, float $amount, string $date): array
    {
        return DB::table('accounts_payable')->where('tenant_id', $tenantId)->where('status', 'pending')->where('amount', round($amount, 2))
            ->whereBetween('due_date', [date('Y-m-d', strtotime($date.' -15 days')), date('Y-m-d', strtotime($date.' +15 days'))])
            ->orderBy('due_date')->limit(5)->get(['id', 'description', 'supplier_name', 'due_date', 'amount'])->map(fn ($r) => (array) $r)->all();
    }

    private function link(string $lineId, string $transactionId, bool $createdHere, ?string $userId): void
    {
        DB::table('finance_bank_lines')->where('id', $lineId)->update(['status' => 'matched', 'transaction_id' => $transactionId, 'created_here' => $createdHere,
            'reconciled_by' => $userId, 'reconciled_at' => now()->utc(), 'updated_at' => now()->utc()]);
    }

    private function line(string $tenantId, string $id, ?string $status = null): object
    {
        $l = DB::table('finance_bank_lines')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $l) {
            throw new InvalidArgumentException('Linha do extrato não encontrada.');
        }
        if ($status && $l->status !== $status) {
            throw new InvalidArgumentException('Esta linha já foi conciliada ou ignorada.');
        }

        return $l;
    }

    private function get(string $id): array
    {
        return (array) DB::table('finance_bank_lines')->where('id', $id)->first();
    }

    private function account(string $tenantId, string $id): void
    {
        if (! DB::table('finance_accounts')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
            throw new InvalidArgumentException('Conta não encontrada.');
        }
    }
}
