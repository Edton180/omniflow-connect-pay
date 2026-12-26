<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * PCMSO e ASO (fase 3a): vencimento de cada exame feito pelas regras do PCMSO da empresa, e o
 * ASO, que ao ser emitido congela empresa, funcionário, riscos, exames e médico e não muda mais.
 */
class SstPcmso
{
    /** Regras do PCMSO que valem para o funcionário (cargo e GHE vazios valem para todos). */
    public static function rulesFor(object $employee): \Illuminate\Support\Collection
    {
        return DB::table('sst_exam_rules')->where('company_id', $employee->company_id)
            ->where(fn ($q) => $q->whereNull('role_id')->orWhere('role_id', $employee->role_id))
            ->where(fn ($q) => $q->whereNull('ghe_id')->orWhere('ghe_id', $employee->ghe_id))
            ->get();
    }

    /** Próximo vencimento do exame: a menor periodicidade entre as regras que valem para o funcionário. */
    public static function nextDue(string $employeeId, string $examId, ?string $performedAt): ?string
    {
        $employee = DB::table('sst_employees')->where('id', $employeeId)->first();
        if (! $employee || ! $performedAt) {
            return null;
        }
        $months = self::rulesFor($employee)->where('exam_id', $examId)->pluck('periodic_months')->filter()->min();

        return $months ? Carbon::parse($performedAt)->addMonthsNoOverflow((int) $months)->toDateString() : null;
    }

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);
        if ($table === 'sst_employee_exams') {
            unset($changes['next_due']);
            if ($old && ! empty($old['aso_id']) && DB::table('sst_asos')->where('id', $old['aso_id'])->value('status') === 'issued') {
                throw new DataException('Este exame faz parte de um ASO emitido e não pode ser alterado.', 409, 'locked');
            }
            $changes['next_due'] = self::nextDue((string) ($merged['employee_id'] ?? ''), (string) ($merged['exam_id'] ?? ''), $merged['performed_at'] ?? null);
            if (! empty($merged['aso_id']) && (string) DB::table('sst_asos')->where('id', $merged['aso_id'])->value('employee_id') !== (string) ($merged['employee_id'] ?? '')) {
                throw new DataException('O exame e o ASO precisam ser do mesmo funcionário.', 422, 'invalid_reference');
            }
        }
        if ($table === 'sst_exam_rules' && isset($merged['periodic_months']) && $merged['periodic_months'] !== null && ((int) $merged['periodic_months'] < 1 || (int) $merged['periodic_months'] > 120)) {
            throw new DataException('Periodicidade entre 1 e 120 meses.', 422, 'invalid_value');
        }
        if ($table === 'sst_asos') {
            unset($changes['snapshot'], $changes['issued_at'], $changes['auth_code']);
            if ($old === null) {
                $changes['status'] = 'draft';
            } elseif (($old['status'] ?? null) === 'issued') {
                throw new DataException('ASO emitido não pode ser alterado.', 409, 'locked');
            } elseif (($changes['status'] ?? null) === 'issued') {
                if (empty($merged['doctor_id']) || empty($merged['result'])) {
                    throw new DataException('Para emitir, escolha o médico e o resultado.', 422, 'missing_fields');
                }
                $changes['snapshot'] = json_encode(self::snapshot($merged), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $changes['issued_at'] = now()->toDateTimeString();
                $changes['auth_code'] = self::authCode(); // conferência pública pelo QR Code do ASO
            }
        }

        return $changes;
    }

    /** Código de conferência único entre ASO, certificados e programas (/validar/{código}). */
    public static function authCode(): string
    {
        do {
            $code = substr(str_replace(['0', 'O', '1', 'I'], '', strtoupper(bin2hex(random_bytes(8)))), 0, 10);
        } while (strlen($code) < 10 || DB::table('sst_asos')->where('auth_code', $code)->exists()
            || DB::table('sst_programs')->where('auth_code', $code)->exists() || DB::table('sst_training_participants')->where('cert_code', $code)->exists());

        return $code;
    }

    public static function checkDelete(string $table, array $old): void
    {
        if ($table === 'sst_asos' && ($old['status'] ?? null) === 'issued') {
            throw new DataException('ASO emitido não pode ser excluído.', 409, 'locked');
        }
        if ($table === 'sst_employee_exams' && ! empty($old['aso_id']) && DB::table('sst_asos')->where('id', $old['aso_id'])->value('status') === 'issued') {
            throw new DataException('Este exame faz parte de um ASO emitido.', 409, 'locked');
        }
    }

    /** Riscos a que o funcionário está exposto: os da empresa toda e os do setor, GHE ou cargo dele. */
    public static function risksFor(object $e): array
    {
        return DB::table('sst_risks')->where('company_id', $e->company_id)->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('sector_id')->orWhere('sector_id', $e->sector_id))
            ->where(fn ($q) => $q->whereNull('ghe_id')->orWhere('ghe_id', $e->ghe_id))
            ->where(fn ($q) => $q->whereNull('role_id')->orWhere('role_id', $e->role_id))
            ->orderBy('hazard_type')->orderBy('hazard')->get(['hazard_type', 'hazard', 'esocial_code'])
            ->map(fn ($r) => (array) $r)->all();
    }

    public static function snapshot(array $a): array
    {
        $e = DB::table('sst_employees')->where('id', $a['employee_id'])->first();
        $c = DB::table('sst_companies')->where('id', $a['company_id'])->first();
        $name = fn (string $t, $id) => $id ? DB::table($t)->where('id', $id)->value('name') : null;
        $doctor = DB::table('sst_professionals')->where('id', $a['doctor_id'])->first(['name', 'council', 'council_number', 'council_state']);

        return [
            'company' => $c ? ['name' => $c->name, 'doc_type' => $c->doc_type, 'document' => $c->document] : null,
            'employee' => $e ? [
                'name' => $e->name, 'cpf' => $e->cpf, 'birth_date' => $e->birth_date, 'registration' => $e->registration,
                'role' => $name('sst_roles', $e->role_id), 'sector' => $name('sst_sectors', $e->sector_id), 'ghe' => $name('sst_ghes', $e->ghe_id),
            ] : null,
            'risks' => $e ? self::risksFor($e) : [],
            'exams' => DB::table('sst_employee_exams as x')->join('sst_exams as ex', 'ex.id', '=', 'x.exam_id')
                ->where('x.aso_id', $a['id'])->orderBy('x.performed_at')
                ->get(['ex.name', 'x.performed_at', 'x.result'])->map(fn ($r) => (array) $r)->all(),
            'doctor' => $doctor ? (array) $doctor : null,
        ];
    }
}
