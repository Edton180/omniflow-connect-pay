<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Acidentes (CAT) e afastamentos (fase 4b). O acidente abre uma tarefa "Emitir CAT" com o prazo
 * legal (primeiro dia útil seguinte; óbito, no mesmo dia), que é concluída quando a CAT é emitida.
 */
class SstLeaves
{
    public const KINDS = ['tipico' => 'típico', 'trajeto' => 'de trajeto', 'doenca' => 'doença do trabalho'];

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);
        if ($table === 'sst_leaves') {
            unset($changes['days']);
            if (empty($merged['starts_on'])) {
                throw new DataException('Informe o início do afastamento.', 422, 'missing_fields');
            }
            if (! empty($merged['ends_on']) && $merged['ends_on'] < $merged['starts_on']) {
                throw new DataException('O retorno não pode ser antes do início.', 422, 'invalid_value');
            }
            if (array_key_exists('cid', $changes)) {
                $changes['cid'] = self::cid($changes['cid']);
            }
            // Dias corridos, contando o primeiro e o último dia
            $changes['days'] = empty($merged['ends_on']) ? null
                : Carbon::parse($merged['starts_on'])->diffInDays(Carbon::parse($merged['ends_on'])) + 1;
        }
        if ($table === 'sst_accidents') {
            unset($changes['task_id']);
            if (empty($merged['occurred_at'])) {
                throw new DataException('Informe a data e a hora do acidente.', 422, 'missing_fields');
            }
            if (array_key_exists('cid', $changes)) {
                $changes['cid'] = self::cid($changes['cid']);
            }
            if (array_key_exists('status', $changes)) {
                $changes['cat_issued_at'] = $changes['status'] === 'issued' ? ($merged['cat_issued_at'] ?? null ?: now()->toDateString()) : null;
            }
        }

        return $changes;
    }

    /** CID-10 só com letra e números (ex.: S62.5 vira S625). */
    private static function cid($v): ?string
    {
        $v = preg_replace('/[^A-Z0-9]/', '', strtoupper((string) $v));
        if ($v === '') {
            return null;
        }
        if (! preg_match('/^[A-Z]\d{2,3}$/', $v)) {
            throw new DataException('CID inválido: use a letra e os números (ex.: S62.5).', 422, 'invalid_value');
        }

        return $v;
    }

    /** Prazo legal da CAT: óbito no mesmo dia; senão o primeiro dia útil seguinte (sem fim de semana nem feriado da empresa). */
    public static function catDeadline(Carbon $at, bool $death, ?string $tenantId = null): Carbon
    {
        if ($death) {
            return $at->copy()->endOfDay();
        }
        $holidays = $tenantId ? DB::table('holidays')->where('tenant_id', $tenantId)->get(['date', 'every_year']) : collect();
        $isHoliday = fn (Carbon $d) => $holidays->contains(fn ($h) => $h->every_year
            ? substr((string) $h->date, 5, 5) === $d->format('m-d')
            : substr((string) $h->date, 0, 10) === $d->toDateString());
        $d = $at->copy()->addDay();
        while ($d->isWeekend() || $isHoliday($d)) {
            $d->addDay();
        }

        return $d->endOfDay();
    }

    private static function catTask(array $row): array
    {
        $at = Carbon::parse($row['occurred_at'], 'UTC');

        return [
            'description' => 'Acidente '.(self::KINDS[$row['kind'] ?? 'tipico'] ?? '').' em '.$at->copy()->setTimezone(self::tz())->format('d/m/Y H:i').'. Prazo legal: '.(! empty($row['death']) ? 'imediato (óbito).' : 'primeiro dia útil seguinte.'),
            'due_at' => self::catDeadline($at->copy()->setTimezone(self::tz()), ! empty($row['death']), $row['tenant_id'] ?? null)->setTimezone('UTC')->format('Y-m-d H:i:s'),
        ];
    }

    /** Depois de gravar o acidente: abre, atualiza ou conclui a tarefa "Emitir CAT". */
    public static function syncAccident(array $row): void
    {
        $issued = ($row['status'] ?? 'pending') === 'issued';
        if (! empty($row['task_id'])) {
            // Data do acidente corrigida ou óbito marcado depois: o prazo da tarefa acompanha
            DB::table('tasks')->where('id', $row['task_id'])->where('tenant_id', $row['tenant_id'])
                ->update($issued
                    ? ['status' => 'done', 'completed_at' => DB::raw('COALESCE(completed_at, CURRENT_TIMESTAMP)'), 'updated_at' => now()]
                    : self::catTask($row) + ['status' => 'pending', 'completed_at' => null, 'updated_at' => now()]);

            return;
        }
        if ($issued) {
            return;
        }
        $name = DB::table('sst_employees')->where('id', $row['employee_id'])->value('name');
        $id = (string) Str::uuid();
        DB::table('tasks')->insert(self::catTask($row) + [
            'id' => $id, 'tenant_id' => $row['tenant_id'],
            'title' => mb_substr("Emitir CAT: {$name}", 0, 255),
            'status' => 'pending', 'priority' => 'high', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('sst_accidents')->where('id', $row['id'])->update(['task_id' => $id]);
    }

    /** Acidente excluído: a tarefa ainda aberta sai junto; os afastamentos perdem o vínculo. */
    public static function accidentRemoved(array $old): void
    {
        if (! empty($old['task_id'])) {
            DB::table('tasks')->where('id', $old['task_id'])->where('status', '!=', 'done')->delete();
        }
        DB::table('sst_leaves')->where('accident_id', $old['id'])->update(['accident_id' => null]);
    }

    private static function tz(): string
    {
        return (string) config('app.business_timezone', 'America/Sao_Paulo');
    }
}
