<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Viewer;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Faturamento da clínica de SST: contrato com cada empresa atendida (valor fixo, por vida e tabela de
 * preços de exames, programas e treinamentos), pré-faturamento do mês para conferir e ajustar, e a
 * fatura, que vira conta a receber no Financeiro (com categoria e centro de custo) e pode ir pelo WhatsApp.
 */
class SstBilling
{
    public const PRICE_KINDS = ['exam', 'program', 'training', 'other'];

    public const ITEM_KINDS = ['fee', 'lives', 'exam', 'program', 'training', 'other'];

    // ------------------------------------------------------------------ contratos

    public static function contracts(string $tenantId, ?string $companyId): array
    {
        $rows = DB::table('sst_contracts as k')->join('sst_companies as c', 'c.id', '=', 'k.company_id')
            ->leftJoin('finance_categories as fc', 'fc.id', '=', 'k.category_id')->leftJoin('finance_cost_centers as cc', 'cc.id', '=', 'k.cost_center_id')
            ->where('k.tenant_id', $tenantId)->when($companyId, fn ($q) => $q->where('k.company_id', $companyId))
            ->orderBy('c.name')->orderByDesc('k.starts_on')
            ->get(['k.*', 'c.name as company', 'c.trade_name', 'fc.name as category_name', 'cc.name as cost_center_name']);
        $prices = DB::table('sst_contract_prices')->whereIn('contract_id', $rows->pluck('id')->all() ?: ['-'])->orderBy('kind')->orderBy('description')->get()->groupBy('contract_id');

        return $rows->map(function ($k) use ($prices) {
            $k->prices = ($prices[$k->id] ?? collect())->values()->all();

            return $k;
        })->all();
    }

    public static function saveContract(Viewer $viewer, string $tenantId, array $in): object
    {
        $company = self::company($tenantId, (string) ($in['company_id'] ?? ''));
        $money = fn ($k) => max(0, round((float) ($in[$k] ?? 0), 2));
        $starts = self::date($in['starts_on'] ?? null) ?? throw new DataException('Informe o início do contrato.', 422, 'missing_fields');
        $ends = self::date($in['ends_on'] ?? null);
        if ($ends && $ends < $starts) {
            throw new DataException('O fim do contrato vem antes do início.', 422, 'invalid_value');
        }
        $row = [
            'company_id' => $company->id, 'title' => mb_substr(trim((string) ($in['title'] ?? '')) ?: 'Contrato de SST', 0, 160),
            'status' => in_array($in['status'] ?? 'active', ['active', 'suspended', 'ended'], true) ? ($in['status'] ?? 'active') : 'active',
            'monthly_fee' => $money('monthly_fee'), 'price_per_life' => $money('price_per_life'), 'min_lives' => max(0, (int) ($in['min_lives'] ?? 0)),
            'starts_on' => $starts, 'ends_on' => $ends, 'billing_day' => max(1, min(28, (int) ($in['billing_day'] ?? 1))), 'due_days' => max(0, min(120, (int) ($in['due_days'] ?? 10))),
            'category_id' => self::ref('finance_categories', $tenantId, $in['category_id'] ?? null, fn ($q) => $q->where('kind', 'income'), 'Escolha uma categoria de receita.'),
            'cost_center_id' => self::ref('finance_cost_centers', $tenantId, $in['cost_center_id'] ?? null, null, 'Centro de custo não encontrado.'),
            'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 2000) ?: null, 'updated_at' => now(),
        ];
        $prices = self::prices($tenantId, (array) ($in['prices'] ?? []));
        $id = (string) ($in['id'] ?? '');
        DB::transaction(function () use (&$id, $tenantId, $row, $prices, $viewer) {
            if ($id !== '') {
                if (! DB::table('sst_contracts')->where('tenant_id', $tenantId)->where('id', $id)->update($row)
                    && ! DB::table('sst_contracts')->where('tenant_id', $tenantId)->where('id', $id)->exists()) {
                    throw new DataException('Contrato não encontrado.', 404, 'not_found');
                }
            } else {
                $id = Schema::newId();
                DB::table('sst_contracts')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'created_by' => $viewer->id, 'created_at' => now()]);
            }
            DB::table('sst_contract_prices')->where('contract_id', $id)->delete();
            foreach ($prices as $p) {
                DB::table('sst_contract_prices')->insert($p + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'contract_id' => $id, 'created_at' => now(), 'updated_at' => now()]);
            }
        });

        return collect(self::contracts($tenantId, $company->id))->firstWhere('id', $id);
    }

    /** Contrato já faturado não é apagado: passa a encerrado. */
    public static function deleteContract(string $tenantId, string $id): string
    {
        $k = DB::table('sst_contracts')->where('tenant_id', $tenantId)->where('id', $id)->first() ?? throw new DataException('Contrato não encontrado.', 404, 'not_found');
        if (DB::table('sst_billings')->where('contract_id', $k->id)->where('status', 'billed')->exists()) {
            DB::table('sst_contracts')->where('id', $k->id)->update(['status' => 'ended', 'ends_on' => $k->ends_on ?? now()->toDateString(), 'updated_at' => now()]);

            return 'ended';
        }
        DB::transaction(function () use ($k) {
            DB::table('sst_billings')->where('contract_id', $k->id)->delete();
            DB::table('sst_contract_prices')->where('contract_id', $k->id)->delete();
            DB::table('sst_contracts')->where('id', $k->id)->delete();
        });

        return 'deleted';
    }

    // ------------------------------------------------------------------ pré-faturamento

    /** Contratos ativos no mês com a fatura (rascunho, faturada) ou só a prévia do que seria cobrado. */
    public static function billings(string $tenantId, string $period): array
    {
        [$a, $b] = self::period($period);
        $contracts = DB::table('sst_contracts as k')->join('sst_companies as c', 'c.id', '=', 'k.company_id')
            ->where('k.tenant_id', $tenantId)->where('k.starts_on', '<=', $b->toDateString())->where(fn ($w) => $w->whereNull('k.ends_on')->orWhere('k.ends_on', '>=', $a->toDateString()))
            ->where(fn ($w) => $w->where('k.status', '!=', 'suspended')->orWhereExists(fn ($e) => $e->from('sst_billings')->whereColumn('contract_id', 'k.id')->where('period', $period)))
            ->orderBy('c.name')->get(['k.id', 'k.title', 'k.company_id', 'k.status', 'c.name as company', 'c.trade_name']);
        $bills = DB::table('sst_billings')->where('tenant_id', $tenantId)->where('period', $period)->get()->keyBy('contract_id');
        $out = [];
        foreach ($contracts as $k) {
            $bill = $bills[$k->id] ?? null;
            if ($bill) {
                $bill->items = json_decode($bill->items, true) ?: [];
                // Situação da NFS-e (fica na ordem de serviço do faturamento)
                $f = $bill->service_order_id ? json_decode((string) DB::table('service_orders')->where('id', $bill->service_order_id)->value('fiscal_data'), true) : null;
                $bill->nfse = $f ? ['status' => $f['status'] ?? null, 'numero' => $f['numero'] ?? null, 'pdf' => $f['danfe_url'] ?? $f['pdf_url'] ?? $f['url'] ?? null, 'mensagem' => $f['mensagem'] ?? null] : null;
            }
            $out[] = ['contract' => $k, 'billing' => $bill, 'preview' => $bill ? null : self::compute($tenantId, $k->id, $period)];
        }

        return ['period' => $period, 'rows' => $out, 'totals' => [
            'draft' => round((float) $bills->where('status', 'draft')->sum('total'), 2),
            'billed' => round((float) $bills->where('status', 'billed')->sum('total'), 2),
            'preview' => round(array_sum(array_map(fn ($r) => $r['preview']['total'] ?? 0, $out)), 2),
        ]];
    }

    /** Monta (ou refaz) o rascunho das faturas do mês. Fatura já lançada não muda. */
    public static function generate(string $tenantId, string $period, array $contractIds = []): array
    {
        self::period($period);
        $done = 0;
        foreach (self::billings($tenantId, $period)['rows'] as $r) {
            $k = $r['contract'];
            if (($contractIds && ! in_array($k->id, $contractIds, true)) || ($r['billing'] && $r['billing']->status !== 'draft')) {
                continue;
            }
            $c = self::compute($tenantId, $k->id, $period);
            $manual = $r['billing'] ? array_values(array_filter($r['billing']->items, fn ($i) => ($i['kind'] ?? '') === 'other')) : [];
            $items = [...$c['items'], ...$manual];
            $values = ['items' => json_encode($items, JSON_UNESCAPED_UNICODE), 'total' => self::sum($items), 'due_date' => $c['due_date'], 'updated_at' => now()];
            if ($r['billing']) {
                DB::table('sst_billings')->where('id', $r['billing']->id)->update($values);
            } else {
                DB::table('sst_billings')->insertOrIgnore($values + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'company_id' => $k->company_id, 'contract_id' => $k->id,
                    'period' => $period, 'status' => 'draft', 'created_at' => now()]);
            }
            $done++;
        }

        return ['generated' => $done];
    }

    /** Ajuste do rascunho: tira linhas calculadas, muda a quantidade ou o preço e põe linhas avulsas. */
    public static function saveBilling(string $tenantId, string $id, array $items, ?string $due): array
    {
        $bill = self::draft($tenantId, $id);
        $clean = [];
        foreach (array_slice($items, 0, 200) as $i) {
            if (! is_array($i) || trim((string) ($i['description'] ?? '')) === '' || ! in_array($i['kind'] ?? '', self::ITEM_KINDS, true)) {
                continue;
            }
            $qty = max(0, round((float) ($i['quantity'] ?? 1), 2));
            $unit = max(0, round((float) ($i['unit_price'] ?? 0), 2));
            if ($qty <= 0) {
                continue;
            }
            $clean[] = ['kind' => $i['kind'], 'description' => mb_substr(trim($i['description']), 0, 200), 'quantity' => $qty, 'unit_price' => $unit,
                'total' => round($qty * $unit, 2), 'refs' => array_values(array_filter((array) ($i['refs'] ?? []), 'is_string'))];
        }
        DB::table('sst_billings')->where('id', $bill->id)->update(['items' => json_encode($clean, JSON_UNESCAPED_UNICODE), 'total' => self::sum($clean),
            'due_date' => self::date($due) ?? $bill->due_date, 'updated_at' => now()]);

        return ['billing' => self::billing($bill->id)];
    }

    /** Lança a fatura em Contas a receber e, se pedir, manda o resumo pelo WhatsApp. */
    public static function bill(Viewer $viewer, string $tenantId, string $id, bool $send): array
    {
        $bill = self::draft($tenantId, $id);
        $items = json_decode($bill->items, true) ?: [];
        if ((float) $bill->total <= 0) {
            throw new DataException('A fatura está zerada: confira os itens antes de lançar.', 422, 'invalid_value');
        }
        $k = DB::table('sst_contracts')->where('id', $bill->contract_id)->first();
        $c = DB::table('sst_companies')->where('id', $bill->company_id)->first();
        $name = $c->trade_name ?: $c->name;
        [$y, $m] = explode('-', $bill->period);
        $receivable = Schema::newId();
        DB::transaction(function () use ($bill, $items, $k, $c, $name, $y, $m, $receivable, $viewer) {
            $contact = SstPortal::companyContact($c);
            DB::table('accounts_receivable')->insert([
                'id' => $receivable, 'tenant_id' => $bill->tenant_id, 'contact_id' => $contact, 'amount' => $bill->total, 'due_date' => $bill->due_date ?? now()->addDays(10)->toDateString(),
                'status' => 'pending', 'installment_number' => 1, 'total_installments' => 1, 'description' => mb_substr("Segurança do Trabalho {$m}/{$y} · {$name}", 0, 255),
                'category_id' => $k->category_id, 'cost_center_id' => $k->cost_center_id,
                'metadata' => json_encode(['sst_billing_id' => $bill->id, 'sst_company_id' => $c->id]), 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('sst_billings')->where('id', $bill->id)->update(['status' => 'billed', 'receivable_id' => $receivable, 'billed_by' => $viewer->id, 'billed_at' => now(), 'updated_at' => now()]);
            // Turmas cobradas aqui não são cobradas de novo pela tela de Treinamentos
            $trainings = array_merge(...array_map(fn ($i) => ($i['kind'] ?? '') === 'training' ? (array) ($i['refs'] ?? []) : [], $items ?: [[]]));
            if ($trainings) {
                DB::table('sst_trainings')->where('tenant_id', $bill->tenant_id)->whereIn('id', $trainings)->update(['billed' => true, 'billed_at' => now()]);
            }
        });
        $note = null;
        if ($send) {
            $lines = implode("\n", array_map(fn ($i) => '• '.$i['description'].': R$ '.number_format($i['total'], 2, ',', '.'), $items));
            $body = "Olá! Segue o resumo da Segurança do Trabalho de {$m}/{$y} ({$name}):\n\n{$lines}\n\nTotal: R$ ".number_format((float) $bill->total, 2, ',', '.')
                .'. Vencimento: '.CarbonImmutable::parse($bill->due_date ?? now())->format('d/m/Y').'.';
            $note = SstPortal::whatsapp($bill->tenant_id, fn () => SstPortal::companyContact(DB::table('sst_companies')->where('id', $c->id)->first()), $body, $viewer->id);
        }

        return ['billing' => self::billing($bill->id), 'receivable_id' => $receivable, 'sent' => $send && $note === null, 'note' => $note];
    }

    /**
     * NFS-e do faturamento já lançado: monta uma ordem de serviço com os itens (uma vez só) e emite pela
     * configuração fiscal da empresa (Configurações › Fiscal). O tomador é a empresa atendida.
     */
    public static function nfse(Viewer $viewer, string $tenantId, string $id): array
    {
        $bill = DB::table('sst_billings')->where('tenant_id', $tenantId)->where('id', $id)->first() ?? throw new DataException('Faturamento não encontrado.', 404, 'not_found');
        if ($bill->status !== 'billed') {
            throw new DataException('Lance o faturamento em Contas a receber antes de emitir a nota.', 422, 'not_billed');
        }
        $c = DB::table('sst_companies')->where('id', $bill->company_id)->first();
        $name = $c->trade_name ?: $c->name;
        [$y, $m] = explode('-', $bill->period);
        $order = $bill->service_order_id;
        if (! $order) {
            $order = DB::transaction(function () use ($viewer, $tenantId, $bill, $c, $name, $y, $m) {
                $id = Schema::newId();
                $number = (int) DB::table('service_orders')->where('tenant_id', $tenantId)->lockForUpdate()->max('order_number') + 1;
                DB::table('service_orders')->insert(['id' => $id, 'tenant_id' => $tenantId, 'order_number' => $number, 'contact_id' => SstPortal::companyContact($c),
                    'title' => mb_substr("Segurança do Trabalho {$m}/{$y} · {$name}", 0, 255), 'status' => 'completed', 'priority' => 'medium', 'completed_at' => now(),
                    'total_value' => $bill->total, 'discount_value' => 0, 'receipt_type' => 'nfse', 'payment_status' => 'pending', 'created_by' => $viewer->id,
                    'metadata' => json_encode(['sst_billing_id' => $bill->id]), 'created_at' => now(), 'updated_at' => now()]);
                foreach (json_decode((string) $bill->items, true) ?: [] as $i) {
                    DB::table('service_order_items')->insert(['id' => Schema::newId(), 'service_order_id' => $id, 'description' => mb_substr((string) $i['description'], 0, 255),
                        'quantity' => (float) $i['quantity'], 'unit_price' => (float) $i['unit_price'], 'total' => (float) $i['total'], 'discount' => 0, 'created_at' => now(), 'updated_at' => now()]);
                }
                DB::table('sst_billings')->where('id', $bill->id)->update(['service_order_id' => $id, 'updated_at' => now()]);

                return $id;
            });
        }
        $dest = array_filter(['nome' => $c->name, 'cep' => $c->zip, 'logradouro' => $c->address, 'numero' => $c->number, 'complemento' => $c->complement, 'bairro' => $c->district,
            'municipio' => $c->city, 'uf' => $c->state, 'email' => $c->email, 'telefone' => $c->phone], fn ($v) => $v !== null && $v !== '');
        try {
            $fiscal = app(\App\Services\Pdv\FiscalService::class)->issue($order, $c->document, 'nfse', $dest);
        } catch (\InvalidArgumentException $e) {
            throw new DataException($e->getMessage(), 422, 'fiscal');
        }

        return ['fiscal' => $fiscal, 'service_order_id' => $order];
    }

    public static function cancel(string $tenantId, string $id): array
    {
        $bill = self::draft($tenantId, $id);
        DB::table('sst_billings')->where('id', $bill->id)->delete();

        return ['ok' => true];
    }

    /**
     * O que o contrato cobra no mês: valor fixo, vidas (ativas em algum dia do mês, ao menos o mínimo),
     * exames feitos, programas e laudos emitidos e turmas concluídas ainda não cobradas, pela tabela de preços.
     */
    public static function compute(string $tenantId, string $contractId, string $period): array
    {
        [$a, $b] = self::period($period);
        $k = DB::table('sst_contracts')->where('tenant_id', $tenantId)->where('id', $contractId)->first() ?? throw new DataException('Contrato não encontrado.', 404, 'not_found');
        [$y, $m] = explode('-', $period);
        $items = [];
        $add = function (string $kind, string $desc, float $qty, float $unit, array $refs = []) use (&$items) {
            if ($qty > 0 && $unit > 0) {
                $items[] = ['kind' => $kind, 'description' => mb_substr($desc, 0, 200), 'quantity' => $qty, 'unit_price' => $unit, 'total' => round($qty * $unit, 2), 'refs' => $refs];
            }
        };
        $add('fee', "Mensalidade {$m}/{$y}", 1, (float) $k->monthly_fee);
        $lives = DB::table('sst_employees')->where('company_id', $k->company_id)
            ->where(fn ($w) => $w->whereNull('admission_date')->orWhere('admission_date', '<=', $b->toDateString()))
            ->where(fn ($w) => $w->whereNull('dismissal_date')->orWhere('dismissal_date', '>=', $a->toDateString()))
            ->where(fn ($w) => $w->where('status', '!=', 'dismissed')->orWhereNotNull('dismissal_date'))->count();
        $add('lives', "Vidas no mês ({$lives}".($lives < $k->min_lives ? ", mínimo {$k->min_lives}" : '').')', max($lives, (int) $k->min_lives), (float) $k->price_per_life);
        $prices = DB::table('sst_contract_prices')->where('contract_id', $k->id)->get();
        $examPrice = $prices->where('kind', 'exam')->keyBy('exam_id');
        foreach (DB::table('sst_employee_exams as x')->join('sst_exams as e', 'e.id', '=', 'x.exam_id')->where('x.company_id', $k->company_id)
            ->whereBetween('x.performed_at', [$a->toDateString(), $b->toDateString()])->whereIn('x.exam_id', $examPrice->keys()->all() ?: ['-'])
            ->groupBy('x.exam_id', 'e.name')->get(['x.exam_id', 'e.name', DB::raw('count(*) as n')]) as $r) {
            $add('exam', $r->name, (int) $r->n, (float) $examPrice[$r->exam_id]->price);
        }
        $programPrice = $prices->where('kind', 'program')->keyBy('program_kind');
        foreach (DB::table('sst_programs')->where('company_id', $k->company_id)->where('status', 'issued')
            ->whereBetween('issued_at', [$a->startOfDay(), $b->endOfDay()])->whereIn('kind', $programPrice->keys()->all() ?: ['-'])->get(['id', 'kind', 'title']) as $p) {
            $add('program', $p->title ?: strtoupper($p->kind), 1, (float) $programPrice[$p->kind]->price, [$p->id]);
        }
        $coursePrice = $prices->where('kind', 'training')->keyBy('course_id');
        foreach (DB::table('sst_trainings as t')->join('sst_training_participants as p', 'p.training_id', '=', 't.id')
            ->where('t.tenant_id', $tenantId)->where('t.status', 'done')->where(fn ($w) => $w->whereNull('t.billed')->orWhere('t.billed', false))
            ->where('p.company_id', $k->company_id)->whereBetween('t.starts_at', [$a->startOfDay(), $b->endOfDay()])->whereIn('t.course_id', $coursePrice->keys()->all() ?: ['-'])
            ->groupBy('t.id', 't.title', 't.course_id')->get(['t.id', 't.title', 't.course_id', DB::raw('count(*) as n')]) as $t) {
            $add('training', "Treinamento: {$t->title}", (int) $t->n, (float) $coursePrice[$t->course_id]->price, [$t->id]);
        }
        $billing = $a->setDay((int) $k->billing_day);

        return ['items' => $items, 'total' => self::sum($items), 'lives' => $lives, 'due_date' => $billing->addDays((int) $k->due_days)->toDateString()];
    }

    // ------------------------------------------------------------------ apoio

    public static function period(string $period): array
    {
        if (! preg_match('/^(\d{4})-(0[1-9]|1[0-2])$/', $period)) {
            throw new DataException('Escolha o mês (AAAA-MM).', 422, 'invalid_value');
        }
        $a = CarbonImmutable::parse($period.'-01');

        return [$a, $a->endOfMonth()];
    }

    public static function company(string $tenantId, string $id): object
    {
        return DB::table('sst_companies')->where('tenant_id', $tenantId)->where('id', $id)->first() ?? throw new DataException('Empresa não encontrada.', 404, 'not_found');
    }

    public static function prices(string $tenantId, array $rows): array
    {
        $out = [];
        $seen = [];
        foreach (array_slice($rows, 0, 300) as $p) {
            if (! is_array($p) || ! in_array($p['kind'] ?? '', self::PRICE_KINDS, true)) {
                continue;
            }
            $price = round((float) ($p['price'] ?? 0), 2);
            if ($price <= 0) {
                continue;
            }
            $row = ['kind' => $p['kind'], 'exam_id' => null, 'course_id' => null, 'program_kind' => null, 'price' => $price];
            if ($p['kind'] === 'exam') {
                $e = DB::table('sst_exams')->where('tenant_id', $tenantId)->where('id', (string) ($p['exam_id'] ?? ''))->first(['id', 'name']) ?? throw new DataException('Exame da tabela de preços não encontrado.', 422, 'invalid_reference');
                [$row['exam_id'], $row['description']] = [$e->id, $e->name];
            } elseif ($p['kind'] === 'training') {
                $c = DB::table('sst_courses')->where('tenant_id', $tenantId)->where('id', (string) ($p['course_id'] ?? ''))->first(['id', 'name']) ?? throw new DataException('Curso da tabela de preços não encontrado.', 422, 'invalid_reference');
                [$row['course_id'], $row['description']] = [$c->id, $c->name];
            } elseif ($p['kind'] === 'program') {
                $kind = (string) ($p['program_kind'] ?? '');
                if (! in_array($kind, SstPrograms::KINDS, true)) {
                    throw new DataException('Tipo de programa ou laudo inválido na tabela de preços.', 422, 'invalid_value');
                }
                [$row['program_kind'], $row['description']] = [$kind, mb_substr(trim((string) ($p['description'] ?? '')) ?: strtoupper($kind), 0, 160)];
            } else {
                $row['description'] = mb_substr(trim((string) ($p['description'] ?? '')), 0, 160);
                if ($row['description'] === '') {
                    continue;
                }
            }
            $key = $row['kind'].'|'.($row['exam_id'] ?? $row['course_id'] ?? $row['program_kind'] ?? $row['description']);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $out[] = $row;
        }

        return $out;
    }

    private static function draft(string $tenantId, string $id): object
    {
        $b = DB::table('sst_billings')->where('tenant_id', $tenantId)->where('id', $id)->first() ?? throw new DataException('Fatura não encontrada.', 404, 'not_found');
        if ($b->status !== 'draft') {
            throw new DataException('Esta fatura já foi lançada em Contas a receber.', 409, 'billed');
        }

        return $b;
    }

    private static function billing(string $id): object
    {
        $b = DB::table('sst_billings')->where('id', $id)->first();
        $b->items = json_decode($b->items, true) ?: [];

        return $b;
    }

    private static function sum(array $items): float
    {
        return round(array_sum(array_column($items, 'total')), 2);
    }

    private static function ref(string $table, string $tenantId, mixed $id, ?\Closure $extra, string $error): ?string
    {
        if (empty($id)) {
            return null;
        }
        $q = DB::table($table)->where('tenant_id', $tenantId)->where('id', (string) $id);
        if ($extra) {
            $extra($q);
        }

        return $q->exists() ? (string) $id : throw new DataException($error, 422, 'invalid_reference');
    }

    public static function date(mixed $v): ?string
    {
        return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) ? $v : null;
    }
}
