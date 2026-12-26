<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Treinamentos e eventos de SST (fase 6a). Cursos exigidos por cargo, turmas com vagas, lista de
 * presença assinada, certificado com código de validação, Agenda, lembrete no WhatsApp e cobrança
 * por empresa em Contas a Receber.
 */
class SstTrainings
{
    private const URL = '#^(https://|/)\S{1,499}$#';

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);

        if ($table === 'sst_courses') {
            if (array_key_exists('name', $changes) || $old === null) {
                $changes['name'] = trim((string) ($merged['name'] ?? ''));
                if ($changes['name'] === '') {
                    throw new DataException('Informe o nome do curso.', 422, 'missing_fields');
                }
            }
            if (isset($changes['validity_months']) && ((int) $changes['validity_months'] < 0 || (int) $changes['validity_months'] > 240)) {
                throw new DataException('Validade entre 0 e 240 meses.', 422, 'invalid_value');
            }
            if (isset($changes['hours']) && ((float) $changes['hours'] < 0 || (float) $changes['hours'] > 2000)) {
                throw new DataException('Carga horária inválida.', 422, 'invalid_value');
            }
        }

        if ($table === 'sst_course_requirements') {
            if (empty($merged['course_id']) || empty($merged['company_id'])) {
                throw new DataException('Escolha o curso e a empresa.', 422, 'missing_fields');
            }
            $dup = DB::table('sst_course_requirements')->where('course_id', $merged['course_id'])->where('company_id', $merged['company_id'])
                ->when(empty($merged['role_id']), fn ($q) => $q->whereNull('role_id'), fn ($q) => $q->where('role_id', $merged['role_id']))
                ->when(! empty($merged['id']), fn ($q) => $q->where('id', '!=', $merged['id']))->exists();
            if ($dup) {
                throw new DataException('Este curso já é exigido para este cargo.', 422, 'duplicate');
            }
        }

        if ($table === 'sst_trainings') {
            unset($changes['appointment_id'], $changes['billed_at']);
            // Certificado emitido confere o curso da turma: o curso não muda depois disso
            if ($old && array_key_exists('course_id', $changes) && $changes['course_id'] !== ($old['course_id'] ?? null)
                && DB::table('sst_training_participants')->where('training_id', $old['id'])->whereNotNull('cert_code')->exists()) {
                throw new DataException('A turma já tem certificados emitidos: o curso não muda. Crie uma nova turma.', 422, 'locked');
            }
            $kind = $merged['kind'] ?? 'training';
            if ($kind === 'training' && empty($merged['course_id'])) {
                throw new DataException('Escolha o curso da turma.', 422, 'missing_fields');
            }
            if ($kind === 'event' && trim((string) ($merged['title'] ?? '')) === '') {
                throw new DataException('Informe o nome do evento.', 422, 'missing_fields');
            }
            if (empty($merged['starts_at'])) {
                throw new DataException('Informe a data e a hora de início.', 422, 'missing_fields');
            }
            $start = Carbon::parse($merged['starts_at'], 'UTC');
            if ($kind === 'training' && (array_key_exists('modality', $changes) || array_key_exists('course_id', $changes) || array_key_exists('starts_at', $changes) || $old === null)) {
                $rule = self::modalityRule((string) DB::table('sst_courses')->where('id', $merged['course_id'])->value('nr'), $merged['modality'] ?? 'presencial', $start);
                if ($rule) {
                    throw new DataException($rule, 422, 'modality');
                }
            }
            if (empty($merged['ends_at'])) {
                $hours = $kind === 'training' ? (float) DB::table('sst_courses')->where('id', $merged['course_id'])->value('hours') : 0;
                $changes['ends_at'] = $start->copy()->addMinutes((int) round(max(1, min($hours, 8)) * 60))->toDateTimeString();
            } elseif (Carbon::parse($merged['ends_at'], 'UTC')->lt($start)) {
                throw new DataException('O fim não pode ser antes do início.', 422, 'invalid_value');
            }
            foreach (['price', 'cost'] as $c) {
                if (isset($changes[$c]) && (float) $changes[$c] < 0) {
                    throw new DataException('Valor não pode ser negativo.', 422, 'invalid_value');
                }
            }
            if (array_key_exists('seats', $changes) && $changes['seats'] !== null) {
                if ((int) $changes['seats'] < 1) {
                    throw new DataException('Informe ao menos 1 vaga, ou deixe sem limite.', 422, 'invalid_value');
                }
                if (! empty($merged['id']) && self::taken($merged['id']) > (int) $changes['seats']) {
                    throw new DataException('Há mais inscritos do que essas vagas.', 422, 'no_seats');
                }
            }
            if (! empty($changes['instructor_id']) && trim((string) ($merged['instructor_name'] ?? '')) === '') {
                $changes['instructor_name'] = DB::table('sst_professionals')->where('id', $changes['instructor_id'])->value('name');
            }
            if (array_key_exists('billed', $changes)) {
                if (! empty($old['billed']) && empty($changes['billed'])) {
                    throw new DataException('A cobrança já foi lançada em Contas a Receber.', 422, 'billed');
                }
                if (! empty($changes['billed']) && empty($old['billed']) && (float) ($merged['price'] ?? 0) <= 0) {
                    throw new DataException('Informe o valor por participante antes de cobrar.', 422, 'missing_fields');
                }
            }
        }

        if ($table === 'sst_training_participants') {
            unset($changes['cert_code'], $changes['cert_issued_at'], $changes['valid_until'], $changes['reminder_id']);
            $training = DB::table('sst_trainings')->where('id', $merged['training_id'] ?? null)->first();
            if (! $training) {
                throw new DataException('Turma não encontrada.', 422, 'invalid_reference');
            }
            if ($old === null || array_key_exists('employee_id', $changes) || array_key_exists('training_id', $changes)) {
                if (! empty($training->billed)) {
                    throw new DataException('Turma já cobrada: as inscrições não mudam. Crie uma nova turma para mais participantes.', 422, 'billed');
                }
                if ($training->status === 'canceled') {
                    throw new DataException('Turma cancelada.', 422, 'canceled');
                }
                if ($training->company_id && (string) $training->company_id !== (string) ($merged['company_id'] ?? '')) {
                    throw new DataException('Esta turma é só para funcionários da empresa dela.', 422, 'invalid_reference');
                }
                $dup = DB::table('sst_training_participants')->where('training_id', $training->id)->where('employee_id', $merged['employee_id'] ?? null)
                    ->when(! empty($merged['id']), fn ($q) => $q->where('id', '!=', $merged['id']))->exists();
                if ($dup) {
                    throw new DataException('Funcionário já inscrito nesta turma.', 422, 'duplicate');
                }
                if ($old === null && $training->seats && self::taken($training->id) >= (int) $training->seats) {
                    throw new DataException('Turma sem vagas.', 422, 'no_seats');
                }
            }
            if (! empty($changes['signature_url'])) {
                if (! preg_match(self::URL, (string) $changes['signature_url'])) {
                    throw new DataException('Arquivo da assinatura inválido.', 422, 'invalid_value');
                }
                $changes['signed_at'] = now()->toDateTimeString(); // hora do servidor
                $changes['status'] = 'present';
            } else {
                unset($changes['signed_at']);
            }
            if (isset($changes['score']) && ((float) $changes['score'] < 0 || (float) $changes['score'] > 100)) {
                throw new DataException('Nota entre 0 e 100.', 422, 'invalid_value');
            }
            // Presença marca aprovado (a nota ou o instrutor podem reprovar); falta reprova
            if (($changes['status'] ?? null) === 'present' && ($old['status'] ?? null) !== 'present' && ! array_key_exists('passed', $changes)) {
                $changes['passed'] = true;
            }
            if (($changes['status'] ?? null) === 'absent') {
                $changes['passed'] = false;
            }
            $changes = array_merge($changes, self::certificate(array_merge($merged, $changes), $training));
        }

        return $changes;
    }

    /** NR-35: só presencial desde 16/07/2026 (Portaria MTE nº 1.259/2026). */
    public const NR35_PRESENTIAL_FROM = '2026-07-16';

    /** Prazo para refazer presencialmente os treinamentos iniciais de NR-35 feitos a distância ou semipresenciais. */
    public const NR35_REGULARIZE_UNTIL = '2027-07-16';

    /** Nova redação da NR-10 (Portaria MTE nº 737/2026): parte prática presencial, em vigor em 01/06/2027. */
    public const NR10_NEW_FROM = '2027-06-01';

    /** Recusa a modalidade que a norma do curso não permite na data da turma; null quando pode. */
    public static function modalityRule(string $nr, string $modality, Carbon $start): ?string
    {
        $n = preg_replace('/\D/', '', $nr);
        if ($n === '35' && $modality !== 'presencial' && $start->toDateString() >= self::NR35_PRESENTIAL_FROM) {
            return 'A NR-35 exige treinamento presencial desde 16/07/2026 (Portaria MTE nº 1.259/2026). Mude a modalidade da turma para presencial.';
        }
        if ($n === '10' && $modality === 'ead' && $start->toDateString() >= self::NR10_NEW_FROM) {
            return 'Pela nova NR-10 (em vigor desde 01/06/2027) a parte prática é presencial: use presencial ou semipresencial.';
        }

        return null;
    }

    public static function checkDelete(string $table, array $old): void
    {
        if ($table === 'sst_training_participants' && ! empty($old['cert_code'])) {
            throw new DataException('Certificado já emitido: marque a falta ou a reprovação para cancelá-lo antes de excluir.', 409, 'in_use');
        }
        if ($table === 'sst_training_participants' && DB::table('sst_trainings')->where('id', $old['training_id'])->value('billed')) {
            throw new DataException('Turma já cobrada: as inscrições não mudam.', 409, 'in_use');
        }
        if ($table === 'sst_trainings') {
            if (! empty($old['billed'])) {
                throw new DataException('Turma já cobrada: cancele-a em vez de excluir.', 409, 'in_use');
            }
            if (DB::table('sst_training_participants')->where('training_id', $old['id'])->whereNotNull('cert_code')->exists()) {
                throw new DataException('Turma com certificados emitidos não pode ser excluída.', 409, 'in_use');
            }
        }
    }

    /** Depois de gravar a turma: Agenda, certificados, lembretes e cobrança. */
    public static function afterTrainingSave(array $row, ?array $old): void
    {
        self::syncAppointment($row);
        if ($old !== null && ($row['status'] !== $old['status'] || ($row['ends_at'] ?? null) !== ($old['ends_at'] ?? null) || ($row['course_id'] ?? null) !== ($old['course_id'] ?? null))) {
            $training = (object) $row;
            foreach (DB::table('sst_training_participants')->where('training_id', $row['id'])->get() as $p) {
                $cert = self::certificate((array) $p, $training);
                if ($cert) {
                    DB::table('sst_training_participants')->where('id', $p->id)->update($cert);
                }
            }
        }
        self::syncReminders($row);
        if (! empty($row['billed']) && empty($old['billed'] ?? null)) {
            self::bill($row);
        }
    }

    public static function afterParticipantSave(array $row): void
    {
        $t = DB::table('sst_trainings')->where('id', $row['training_id'])->first();
        if ($t) {
            self::syncReminders((array) $t, $row['id']);
        }
    }

    public static function participantRemoved(array $old): void
    {
        self::dropReminder($old['reminder_id'] ?? null);
    }

    public static function trainingRemoved(array $old): void
    {
        foreach (DB::table('sst_training_participants')->where('training_id', $old['id'])->get(['id', 'reminder_id']) as $p) {
            self::dropReminder($p->reminder_id);
        }
        DB::table('sst_training_participants')->where('training_id', $old['id'])->delete();
        if (! empty($old['appointment_id'])) {
            DB::table('appointments')->where('id', $old['appointment_id'])->where('tenant_id', $old['tenant_id'])->delete();
        }
    }

    /** Inscritos que ocupam vaga (falta não libera: a vaga foi usada). */
    private static function taken(string $trainingId): int
    {
        return DB::table('sst_training_participants')->where('training_id', $trainingId)->count();
    }

    /**
     * Certificado: sai quando a turma está concluída e o participante esteve presente e foi aprovado.
     * Validade = fim da turma + reciclagem do curso. Sem essas condições o certificado é cancelado.
     *
     * @return array<string, mixed> colunas a gravar (vazio quando nada muda)
     */
    private static function certificate(array $p, object $training): array
    {
        $ok = $training->status === 'done' && ($p['status'] ?? null) === 'present' && ! empty($p['passed']);
        if (! $ok) {
            return empty($p['cert_code']) ? [] : ['cert_code' => null, 'cert_issued_at' => null, 'valid_until' => null];
        }
        $months = ($training->kind ?? 'training') === 'training' ? (int) DB::table('sst_courses')->where('id', $training->course_id)->value('validity_months') : 0;
        $end = Carbon::parse($training->ends_at ?: $training->starts_at, 'UTC')->setTimezone(self::tz());
        $valid = $months > 0 ? $end->copy()->addMonthsNoOverflow($months)->toDateString() : null;
        $out = [];
        if (empty($p['cert_code'])) {
            do {
                $code = substr(str_replace(['0', 'O', '1', 'I'], '', strtoupper(bin2hex(random_bytes(8)))), 0, 10);
            } while (strlen($code) < 10 || DB::table('sst_training_participants')->where('cert_code', $code)->exists() || DB::table('sst_programs')->where('auth_code', $code)->exists());
            $out = ['cert_code' => $code, 'cert_issued_at' => now()->toDateTimeString()];
        }
        if (($p['valid_until'] ?? null) !== $valid || $out) {
            $out['valid_until'] = $valid;
        }

        return $out;
    }

    private static function title(array $t): string
    {
        if (($t['kind'] ?? 'training') === 'event') {
            return (string) $t['title'];
        }
        $c = DB::table('sst_courses')->where('id', $t['course_id'])->first(['name', 'nr']);

        return trim(($c->name ?? 'Treinamento').($c && $c->nr && ! str_contains($c->name, $c->nr) ? " ({$c->nr})" : ''));
    }

    private static function syncAppointment(array $t): void
    {
        $label = ($t['kind'] ?? 'training') === 'event' ? 'Evento SST' : 'Treinamento';
        $company = $t['company_id'] ? DB::table('sst_companies')->where('id', $t['company_id'])->first(['name', 'trade_name']) : null;
        $values = [
            'tenant_id' => $t['tenant_id'],
            'title' => mb_substr("{$label}: ".self::title($t), 0, 255),
            'description' => trim(($company ? ($company->trade_name ?: $company->name) : 'Turma aberta')."\n".($t['instructor_name'] ? 'Instrutor: '.$t['instructor_name'] : '')),
            'start_time' => Carbon::parse($t['starts_at'], 'UTC')->format('Y-m-d H:i:s'),
            'end_time' => Carbon::parse($t['ends_at'] ?: $t['starts_at'], 'UTC')->format('Y-m-d H:i:s'),
            'location' => $t['place'] ?? null,
            'status' => match ($t['status']) { 'done' => 'completed', 'planned' => 'scheduled', default => 'cancelled' },
            'metadata' => json_encode(['sst_training_id' => $t['id']]), 'updated_at' => now(),
        ];
        $id = $t['appointment_id'] ?? null;
        if ($id && DB::table('appointments')->where('id', $id)->exists()) {
            DB::table('appointments')->where('id', $id)->update($values);

            return;
        }
        $id = Schema::newId();
        DB::table('appointments')->insert($values + ['id' => $id, 'created_at' => now()]);
        DB::table('sst_trainings')->where('id', $t['id'])->update(['appointment_id' => $id]);
    }

    /** Lembrete no WhatsApp na véspera para cada inscrito (só turma prevista, com lembrete e a mais de 1 h). */
    private static function syncReminders(array $t, ?string $onlyParticipant = null): void
    {
        $start = Carbon::parse($t['starts_at'], 'UTC');
        $active = $t['status'] === 'planned' && ! empty($t['remind']) && $start->gt(now()->addHour());
        $channel = $active ? SstSchedule::whatsappChannel($t['tenant_id']) : null;
        $local = $start->copy()->setTimezone(self::tz());
        $what = ($t['kind'] ?? 'training') === 'event' ? 'do evento '.self::title($t) : 'do treinamento '.self::title($t);
        $q = DB::table('sst_training_participants')->where('training_id', $t['id']);
        foreach (($onlyParticipant ? $q->where('id', $onlyParticipant) : $q)->get() as $p) {
            $pending = $p->reminder_id ? DB::table('scheduled_messages')->where('id', $p->reminder_id)->first() : null;
            if ($pending && $pending->status !== 'pending') {
                continue; // já saiu
            }
            $e = DB::table('sst_employees')->where('id', $p->employee_id)->first();
            $contact = ($channel && $e && $p->status === 'enrolled') ? SstSchedule::contactFor($e) : null;
            if (! $contact) {
                self::dropReminder($p->reminder_id);
                if ($p->reminder_id) {
                    DB::table('sst_training_participants')->where('id', $p->id)->update(['reminder_id' => null]);
                }

                continue;
            }
            $first = explode(' ', trim($e->name))[0];
            $body = "Olá, {$first}! Lembrete {$what} no dia {$local->format('d/m/Y')} às {$local->format('H:i')}"
                .(! empty($t['place']) ? " em {$t['place']}" : '').'. Se não puder participar, responda esta mensagem.';
            $sendAt = $start->copy()->subDay();
            $values = ['tenant_id' => $t['tenant_id'], 'contact_id' => $contact, 'channel_id' => $channel->id, 'body' => $body,
                'send_at' => ($sendAt->lt(now()) ? now() : $sendAt)->format('Y-m-d H:i:s'), 'status' => 'pending', 'updated_at' => now()];
            if ($pending) {
                DB::table('scheduled_messages')->where('id', $pending->id)->update($values);

                continue;
            }
            $id = Schema::newId();
            DB::table('scheduled_messages')->insert($values + ['id' => $id, 'created_at' => now()]);
            DB::table('sst_training_participants')->where('id', $p->id)->update(['reminder_id' => $id]);
        }
    }

    private static function dropReminder(?string $id): void
    {
        if ($id) {
            DB::table('scheduled_messages')->where('id', $id)->where('status', 'pending')->delete();
        }
    }

    /** Uma conta a receber por empresa: participantes (sem os faltosos) × valor por participante. */
    private static function bill(array $t): void
    {
        $title = self::title($t);
        $due = now(self::tz())->addDays(30)->toDateString();
        $rows = DB::table('sst_training_participants')->where('training_id', $t['id'])->where('status', '!=', 'absent')
            ->selectRaw('company_id, count(*) as n')->groupBy('company_id')->get();
        foreach ($rows as $r) {
            $c = DB::table('sst_companies')->where('id', $r->company_id)->first(['name', 'trade_name', 'contact_id']);
            DB::table('accounts_receivable')->insert([
                'id' => Schema::newId(), 'tenant_id' => $t['tenant_id'], 'contact_id' => $c->contact_id ?? null,
                'amount' => round((float) $t['price'] * (int) $r->n, 2), 'due_date' => $due, 'status' => 'pending',
                'installment_number' => 1, 'total_installments' => 1,
                'description' => mb_substr("{$title}: {$r->n} participante(s) · ".($c ? ($c->trade_name ?: $c->name) : ''), 0, 255),
                'metadata' => json_encode(['sst_training_id' => $t['id'], 'sst_company_id' => $r->company_id]),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        DB::table('sst_trainings')->where('id', $t['id'])->update(['billed_at' => now()]);
    }

    private static function tz(): string
    {
        return (string) config('app.business_timezone', 'America/Sao_Paulo');
    }
}
