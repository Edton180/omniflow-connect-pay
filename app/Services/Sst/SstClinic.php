<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Prontuário eletrônico e sala de atendimento: fichas clínicas da clínica, atendimentos do dia (fila,
 * chamada, início e fim registrados aqui) e as medidas dos exames complementares, que também decidem o
 * resultado normal/alterado da audiometria (NR-7, anexo II: limiar até 25 dB NA em todas as frequências).
 */
class SstClinic
{
    public const TABLES = ['sst_clinical_forms', 'sst_consultations', 'sst_employee_exams', 'sst_vaccines', 'sst_employee_vaccines', 'sst_providers', 'sst_provider_prices'];

    public const FIELD_TYPES = ['section', 'text', 'textarea', 'yesno', 'number', 'select'];

    public const STATUSES = ['waiting', 'called', 'in_progress', 'done', 'missed'];

    /** Frequências da audiometria tonal (Hz). */
    public const FREQUENCIES = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);
        if ($table === 'sst_clinical_forms') {
            if (trim((string) ($merged['name'] ?? '')) === '') {
                throw new DataException('Dê um nome à ficha clínica.', 422, 'missing_fields');
            }
            if (array_key_exists('fields', $changes)) {
                $changes['fields'] = self::enc(self::fields($changes['fields']));
            }

            return $changes;
        }

        if ($table === 'sst_consultations') {
            return self::consultation($changes, $old, $merged);
        }
        if ($table === 'sst_vaccines') {
            return self::vaccine($changes, $merged);
        }
        if ($table === 'sst_employee_vaccines') {
            return self::dose($changes, $merged);
        }
        if ($table === 'sst_providers') {
            if (trim((string) ($merged['name'] ?? '')) === '') {
                throw new DataException('Dê um nome ao credenciado.', 422, 'missing_fields');
            }

            return $changes;
        }
        if ($table === 'sst_provider_prices') {
            if (! is_numeric($merged['price'] ?? null) || $merged['price'] < 0 || $merged['price'] > 99999999) {
                throw new DataException('Informe um preço válido.', 422, 'invalid_value');
            }

            return $changes;
        }

        // Exame feito por credenciado: o custo sai da tabela de preço; exame já repassado não muda mais
        unset($changes['payout_id']);
        if ($old && ($old['payout_id'] ?? null) && (array_key_exists('provider_id', $changes) || array_key_exists('provider_cost', $changes))
            && (($changes['provider_id'] ?? $old['provider_id']) !== $old['provider_id'] || (float) ($changes['provider_cost'] ?? $old['provider_cost']) !== (float) $old['provider_cost'])) {
            throw new DataException('Este exame já entrou num repasse ao credenciado: o credenciado e o custo não mudam mais.', 409, 'in_payout');
        }
        $same = $old && ($merged['provider_id'] ?? null) === ($old['provider_id'] ?? null) && ($merged['exam_id'] ?? null) === ($old['exam_id'] ?? null);
        if (! $same && ! ($old['payout_id'] ?? null) && (array_key_exists('provider_id', $changes) || array_key_exists('exam_id', $changes))) {
            if (! ($merged['provider_id'] ?? null)) {
                $changes['provider_cost'] = null;
            } elseif (! array_key_exists('provider_cost', $changes) || $changes['provider_cost'] === null || $changes['provider_cost'] === '') {
                $changes['provider_cost'] = DB::table('sst_provider_prices')->where('provider_id', $merged['provider_id'])->where('exam_id', $merged['exam_id'] ?? null)->value('price');
            }
        }

        if (array_key_exists('measurements', $changes)) {
            $m = self::measurements($changes['measurements']);
            $changes['measurements'] = $m ? self::enc($m) : null;
            // Audiometria: o resultado sai das medidas, para não divergir do audiograma
            if ($m && $m['type'] === 'audiometria' && ($r = self::audiometryResult($m)) !== null) {
                $changes['result'] = $r;
            }
        }

        return $changes;
    }

    private static function consultation(array $changes, ?array $old, array $merged): array
    {
        if (! $old) {
            $changes['day'] ??= now()->toDateString();
            $changes['status'] ??= 'waiting';
            $changes['arrived_at'] ??= now()->toDateTimeString();
            $max = DB::table('sst_consultations')->where('tenant_id', $merged['tenant_id'] ?? '')->where('day', $changes['day'])->max('queue_number');
            $changes['queue_number'] = (int) $max + 1;
            if (empty($changes['kind'])) {
                $changes['kind'] = 'periodico';
            }
            if (! empty($merged['schedule_id'])
                && DB::table('sst_consultations')->where('schedule_id', $merged['schedule_id'])->where('status', '!=', 'missed')->exists()) {
                throw new DataException('Este agendamento já está na sala de atendimento.', 422, 'duplicate');
            }
        } else {
            unset($changes['queue_number']); // a senha não muda
        }
        if (array_key_exists('status', $changes)) {
            $stamp = ['called' => 'called_at', 'in_progress' => 'started_at', 'done' => 'finished_at'][$changes['status']] ?? null;
            if ($stamp && empty($merged[$stamp]) && ! array_key_exists($stamp, $changes)) {
                $changes[$stamp] = now()->toDateTimeString();
            }
            if ($changes['status'] === 'called') {
                $changes['called_at'] = now()->toDateTimeString(); // chamar de novo atualiza o painel
            }
            // Atendimento concluído ou falta: o agendamento acompanha
            if (! empty($merged['schedule_id']) && in_array($changes['status'], ['done', 'missed'], true)) {
                DB::table('sst_exam_schedules')->where('id', $merged['schedule_id'])->where('status', 'scheduled')->update(['status' => $changes['status'], 'updated_at' => now()]);
            }
        }
        if (array_key_exists('answers', $changes)) {
            $changes['answers'] = self::enc(self::answers($changes['answers']));
        }
        if (array_key_exists('vitals', $changes)) {
            $changes['vitals'] = self::enc(self::vitals($changes['vitals']));
        }

        return $changes;
    }

    /** Campos da ficha: texto, sim/não, número, lista e títulos de seção. */
    public static function fields(mixed $v): array
    {
        $v = self::json($v) ?? [];
        if (! is_array($v) || count($v) > 200) {
            throw new DataException('A ficha aceita até 200 campos.', 422, 'invalid_value');
        }
        $out = [];
        foreach ($v as $f) {
            $label = trim((string) ($f['label'] ?? ''));
            $type = (string) ($f['type'] ?? 'text');
            if ($label === '' || ! in_array($type, self::FIELD_TYPES, true)) {
                continue;
            }
            $key = preg_match('/^[a-z0-9_]{1,40}$/', (string) ($f['key'] ?? '')) ? $f['key'] : 'f_'.Str::lower(Str::random(8));
            $field = ['key' => $key, 'label' => mb_substr($label, 0, 200), 'type' => $type];
            if ($type === 'select') {
                $field['options'] = array_values(array_slice(array_filter(array_map(fn ($o) => mb_substr(trim((string) $o), 0, 80), (array) ($f['options'] ?? [])), 'strlen'), 0, 30));
            }
            $out[] = $field;
        }

        return $out;
    }

    private static function answers(mixed $v): array
    {
        $v = self::json($v) ?? [];
        $out = [];
        foreach (array_slice(is_array($v) ? $v : [], 0, 200, true) as $k => $a) {
            if (preg_match('/^[a-z0-9_]{1,40}$/', (string) $k) && (is_scalar($a) || $a === null)) {
                $out[$k] = is_string($a) ? mb_substr($a, 0, 4000) : $a;
            }
        }

        return $out;
    }

    /** Sinais vitais; o IMC sai do peso e da altura. */
    public static function vitals(mixed $v): array
    {
        $v = self::json($v) ?? [];
        $num = fn ($k, $min, $max, $d = 1) => isset($v[$k]) && is_numeric($v[$k]) && $v[$k] >= $min && $v[$k] <= $max ? round((float) $v[$k], $d) : null;
        $out = [
            'pas' => $num('pas', 50, 300), 'pad' => $num('pad', 30, 200), 'fc' => $num('fc', 20, 250), 'temp' => $num('temp', 30, 45),
            'spo2' => $num('spo2', 50, 100), 'weight' => $num('weight', 1, 400), 'height' => $num('height', 0.5, 2.5, 2),
        ];
        $out['bmi'] = $out['weight'] && $out['height'] ? round($out['weight'] / ($out['height'] ** 2), 1) : null;

        return array_filter($out, fn ($x) => $x !== null);
    }

    /** Medidas dos exames: audiometria (limiares por orelha), acuidade visual e espirometria. */
    public static function measurements(mixed $v): ?array
    {
        $v = self::json($v);
        if (! is_array($v) || ! in_array($v['type'] ?? '', ['audiometria', 'acuidade', 'espirometria'], true)) {
            return null;
        }
        $n = fn ($x, $min, $max) => is_numeric($x) && $x >= $min && $x <= $max ? round((float) $x, 2) : null;
        if ($v['type'] === 'audiometria') {
            $ear = function ($e) use ($n) {
                $out = [];
                foreach (self::FREQUENCIES as $f) {
                    $x = $n($e[$f] ?? ($e[(string) $f] ?? null), -10, 120);
                    if ($x !== null) {
                        $out[(string) $f] = (int) $x;
                    }
                }

                return $out;
            };

            return ['type' => 'audiometria', 'right' => $ear((array) ($v['right'] ?? [])), 'left' => $ear((array) ($v['left'] ?? []))];
        }
        if ($v['type'] === 'acuidade') {
            $snellen = fn ($x) => is_string($x) && preg_match('#^20/\d{2,3}$#', $x) ? $x : null;

            return array_filter(['type' => 'acuidade', 'od' => $snellen($v['od'] ?? null), 'oe' => $snellen($v['oe'] ?? null),
                'corrected' => isset($v['corrected']) ? (bool) $v['corrected'] : null, 'color' => in_array($v['color'] ?? null, ['normal', 'alterado'], true) ? $v['color'] : null], fn ($x) => $x !== null);
        }
        $cvf = $n($v['cvf'] ?? null, 0, 10);
        $vef1 = $n($v['vef1'] ?? null, 0, 10);

        return array_filter(['type' => 'espirometria', 'cvf' => $cvf, 'vef1' => $vef1, 'ratio' => $cvf && $vef1 ? round($vef1 / $cvf * 100, 1) : null,
            'cvf_pct' => $n($v['cvf_pct'] ?? null, 0, 200), 'vef1_pct' => $n($v['vef1_pct'] ?? null, 0, 200)], fn ($x) => $x !== null);
    }

    /** Audiometria: normal com todos os limiares até 25 dB; alterado se algum passa; null sem medida. */
    public static function audiometryResult(array $m): ?string
    {
        $all = array_merge(array_values($m['right'] ?? []), array_values($m['left'] ?? []));
        if (! $all) {
            return null;
        }

        return max($all) > 25 ? 'alterado' : 'normal';
    }

    /** Vacina do catálogo: de 1 a 10 doses, um intervalo (em dias) entre cada dose e reforço opcional. */
    private static function vaccine(array $changes, array $merged): array
    {
        if (trim((string) ($merged['name'] ?? '')) === '') {
            throw new DataException('Dê um nome à vacina.', 422, 'missing_fields');
        }
        $doses = (int) ($merged['doses'] ?? 1);
        if ($doses < 1 || $doses > 10) {
            throw new DataException('A vacina tem de 1 a 10 doses.', 422, 'invalid_value');
        }
        if (array_key_exists('intervals', $changes) || array_key_exists('doses', $changes)) {
            $iv = array_values(array_map('intval', (array) (self::json($merged['intervals'] ?? null) ?? [])));
            $iv = array_map(fn ($d) => max(1, min(3650, $d)), array_slice(array_pad($iv, $doses - 1, 30), 0, $doses - 1));
            $changes['intervals'] = self::enc($iv);
        }
        if (array_key_exists('booster_months', $changes) && $changes['booster_months'] !== null && $changes['booster_months'] !== '') {
            $changes['booster_months'] = max(1, min(240, (int) $changes['booster_months']));
        }

        return $changes;
    }

    /** Dose aplicada: a próxima dose (ou o reforço) sai do catálogo da vacina. */
    private static function dose(array $changes, array $merged): array
    {
        $vaccine = DB::table('sst_vaccines')->where('id', $merged['vaccine_id'] ?? null)->first();
        $applied = $merged['applied_on'] ?? null;
        if (! $vaccine || ! $applied) {
            throw new DataException('Informe a vacina e a data da aplicação.', 422, 'missing_fields');
        }
        $applied = \Illuminate\Support\Carbon::parse($applied)->startOfDay();
        if ($applied->isAfter(now()->endOfDay())) {
            throw new DataException('A data da aplicação não pode estar no futuro.', 422, 'invalid_value');
        }
        $dose = (int) ($merged['dose'] ?? 1);
        if ($dose < 1 || $dose > (int) $vaccine->doses + 5) {
            throw new DataException("Esta vacina tem {$vaccine->doses} dose(s), mais os reforços.", 422, 'invalid_value');
        }
        $iv = (array) (json_decode((string) $vaccine->intervals, true) ?? []);
        $next = $dose < (int) $vaccine->doses ? $applied->copy()->addDays((int) ($iv[$dose - 1] ?? 30))
            : ($vaccine->booster_months ? $applied->copy()->addMonthsNoOverflow((int) $vaccine->booster_months) : null);
        $changes['dose'] = $dose;
        $changes['applied_on'] = $applied->toDateString();
        $changes['next_due'] = $next?->toDateString();

        return $changes;
    }

    private static function enc(array $v): string
    {
        return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    private static function json(mixed $v): mixed
    {
        return is_string($v) ? json_decode($v, true) : $v;
    }
}
