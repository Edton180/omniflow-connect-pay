<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;

/**
 * Repasse aos credenciados: os exames do mês feitos por cada credenciado viram uma conta em Contas a
 * pagar, e cada exame fica marcado com o repasse (não entra de novo nem muda de custo).
 */
class SstProviders
{
    /** Exames do mês ainda sem repasse, por credenciado, e os repasses já lançados no mês. */
    public static function payouts(string $tenantId, string $period): array
    {
        self::checkPeriod($period);
        $open = DB::table('sst_employee_exams as x')
            ->join('sst_providers as p', 'p.id', '=', 'x.provider_id')
            ->where('x.tenant_id', $tenantId)->whereNull('x.payout_id')
            ->where('x.performed_at', '>=', "{$period}-01")->where('x.performed_at', '<=', date('Y-m-t', strtotime("{$period}-01")))
            ->groupBy('x.provider_id', 'p.name')
            ->selectRaw('x.provider_id, p.name, count(*) as exams, coalesce(sum(x.provider_cost), 0) as total, sum(case when x.provider_cost is null then 1 else 0 end) as no_price')
            ->orderBy('p.name')->get()->map(fn ($r) => ['provider_id' => $r->provider_id, 'name' => $r->name, 'exams' => (int) $r->exams, 'total' => round((float) $r->total, 2), 'no_price' => (int) $r->no_price])->all();
        $done = DB::table('sst_provider_payouts as o')->join('sst_providers as p', 'p.id', '=', 'o.provider_id')
            ->where('o.tenant_id', $tenantId)->where('o.period', $period)->orderBy('p.name')
            ->get(['o.id', 'o.provider_id', 'p.name', 'o.exams', 'o.total', 'o.due_date', 'o.payable_id', 'o.created_at'])
            ->map(fn ($r) => (array) $r + ['paid' => $r->payable_id ? DB::table('accounts_payable')->where('id', $r->payable_id)->value('status') === 'paid' : false])->all();

        return ['open' => $open, 'payouts' => $done];
    }

    /** Lança o repasse do mês de um credenciado em Contas a pagar. */
    public static function payout(Viewer $viewer, string $tenantId, string $providerId, string $period, ?string $dueDate): array
    {
        self::checkPeriod($period);
        $provider = DB::table('sst_providers')->where('id', $providerId)->where('tenant_id', $tenantId)->first();
        if (! $provider) {
            throw new DataException('Credenciado não encontrado.', 404, 'not_found');
        }
        $due = $dueDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dueDate) ? $dueDate : now()->addDays(10)->toDateString();
        [$y, $m] = explode('-', $period);

        return DB::transaction(function () use ($viewer, $tenantId, $provider, $period, $due, $y, $m) {
            $ids = DB::table('sst_employee_exams')->where('tenant_id', $tenantId)->where('provider_id', $provider->id)->whereNull('payout_id')
                ->where('performed_at', '>=', "{$period}-01")->where('performed_at', '<=', date('Y-m-t', strtotime("{$period}-01")))->lockForUpdate()->pluck('id')->all();
            if (! $ids) {
                throw new DataException('Nenhum exame deste credenciado no mês para repassar.', 422, 'empty');
            }
            $total = round((float) DB::table('sst_employee_exams')->whereIn('id', $ids)->sum('provider_cost'), 2);
            $payable = Schema::newId();
            DB::table('accounts_payable')->insert(['id' => $payable, 'tenant_id' => $tenantId, 'description' => mb_substr("Repasse de exames {$m}/{$y} · {$provider->name}", 0, 255),
                'supplier_name' => mb_substr($provider->name, 0, 255), 'amount' => $total, 'due_date' => $due, 'status' => 'pending', 'installment_number' => 1, 'total_installments' => 1,
                'document' => $provider->document, 'notes' => count($ids).' exame(s) feitos pelo credenciado.', 'created_by' => $viewer->id, 'created_at' => now(), 'updated_at' => now()]);
            $id = Schema::newId();
            DB::table('sst_provider_payouts')->insert(['id' => $id, 'tenant_id' => $tenantId, 'provider_id' => $provider->id, 'period' => $period, 'exams' => count($ids), 'total' => $total,
                'due_date' => $due, 'payable_id' => $payable, 'created_by' => $viewer->id, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('sst_employee_exams')->whereIn('id', $ids)->update(['payout_id' => $id, 'updated_at' => now()]);

            return ['payout_id' => $id, 'payable_id' => $payable, 'exams' => count($ids), 'total' => $total];
        });
    }

    private static function checkPeriod(string $period): void
    {
        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $period)) {
            throw new DataException('Mês inválido.', 422, 'invalid_value');
        }
    }
}
