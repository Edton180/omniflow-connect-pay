<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Services\WhatsappBob\WhatsappBobService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Agendamento de exames (fase 3b). O agendamento é a fonte: o compromisso na Agenda e o lembrete
 * no WhatsApp (mensagem agendada para a véspera) são criados e mantidos a partir dele.
 */
class SstSchedule
{
    public const KINDS = [
        'admissional' => 'admissional', 'periodico' => 'periódico', 'retorno' => 'de retorno ao trabalho',
        'mudanca' => 'de mudança de risco', 'demissional' => 'demissional', 'monitoracao' => 'de monitoração',
    ];

    /** Colunas que só o servidor grava. */
    public static function beforeSave(array $changes, ?array $old): array
    {
        unset($changes['appointment_id'], $changes['reminder_id'], $changes['reminder_note'], $changes['contact_id']);
        $merged = array_merge($old ?? [], $changes);
        if (empty($merged['scheduled_at'])) {
            throw new DataException('Informe a data e a hora do exame.', 422, 'missing_fields');
        }
        if (isset($changes['duration_minutes']) && ((int) $changes['duration_minutes'] < 5 || (int) $changes['duration_minutes'] > 600)) {
            throw new DataException('Duração entre 5 e 600 minutos.', 422, 'invalid_value');
        }

        return $changes;
    }

    /** Depois de gravar: contato do funcionário, compromisso na Agenda e lembrete. */
    public static function sync(array $row): void
    {
        $e = DB::table('sst_employees')->where('id', $row['employee_id'])->first();
        $company = DB::table('sst_companies')->where('id', $row['company_id'])->first();
        if (! $e || ! $company) {
            return;
        }
        $contactId = self::contactFor($e);
        $at = Carbon::parse($row['scheduled_at'], 'UTC');
        $kind = self::KINDS[$row['kind']] ?? $row['kind'];
        $appointment = [
            'tenant_id' => $row['tenant_id'], 'contact_id' => $contactId,
            'title' => mb_substr("Exame {$kind}: {$e->name}", 0, 255),
            'description' => trim(($company->trade_name ?: $company->name)."\n".($row['notes'] ?? '')),
            'start_time' => $at->format('Y-m-d H:i:s'), 'end_time' => $at->copy()->addMinutes((int) ($row['duration_minutes'] ?? 30))->format('Y-m-d H:i:s'),
            'location' => $row['place'] ?? null,
            'status' => match ($row['status']) { 'done' => 'completed', 'scheduled' => 'scheduled', default => 'cancelled' },
            'metadata' => json_encode(['sst_schedule_id' => $row['id']]), 'updated_at' => now(),
        ];
        $appointmentId = $row['appointment_id'] ?? null;
        if ($appointmentId && DB::table('appointments')->where('id', $appointmentId)->exists()) {
            DB::table('appointments')->where('id', $appointmentId)->update($appointment);
        } else {
            $appointmentId = Schema::newId();
            DB::table('appointments')->insert($appointment + ['id' => $appointmentId, 'created_at' => now()]);
        }

        [$reminderId, $note] = self::reminder($row, $e, $contactId, $at, $kind);
        DB::table('sst_exam_schedules')->where('id', $row['id'])->update([
            'contact_id' => $contactId, 'appointment_id' => $appointmentId, 'reminder_id' => $reminderId, 'reminder_note' => $note,
        ]);
    }

    /** Agendamento excluído: some da Agenda e o lembrete que ainda não saiu é apagado. */
    public static function removed(array $old): void
    {
        if (! empty($old['appointment_id'])) {
            DB::table('appointments')->where('id', $old['appointment_id'])->where('tenant_id', $old['tenant_id'])->delete();
        }
        if (! empty($old['reminder_id'])) {
            DB::table('scheduled_messages')->where('id', $old['reminder_id'])->where('status', 'pending')->delete();
        }
    }

    /** @return array{0: ?string, 1: ?string} id do lembrete e, quando não há, o motivo */
    private static function reminder(array $row, object $e, ?string $contactId, Carbon $at, string $kind): array
    {
        $id = $row['reminder_id'] ?? null;
        $pending = $id ? DB::table('scheduled_messages')->where('id', $id)->first() : null;
        $drop = function () use ($pending) {
            if ($pending && $pending->status === 'pending') {
                DB::table('scheduled_messages')->where('id', $pending->id)->delete();
            }
        };
        if ($pending && $pending->status !== 'pending') {
            return [$id, null]; // já saiu: fica o registro
        }
        if (! $row['remind'] || $row['status'] !== 'scheduled') {
            $drop();

            return [null, null];
        }
        if (! $contactId) {
            $drop();

            return [null, 'Funcionário sem WhatsApp cadastrado.'];
        }
        if ($at->lte(now()->addHour())) {
            $drop();

            return [null, 'Exame em menos de 1 hora: sem lembrete.'];
        }
        $channel = self::whatsappChannel($row['tenant_id']);
        if (! $channel) {
            $drop();
            // A API oficial só manda texto livre a quem escreveu nas últimas 24 h: o lembrete precisaria de modelo aprovado
            $official = DB::table('channels')->where('tenant_id', $row['tenant_id'])->whereIn('type', ['whatsapp', 'waba'])->where('status', 'active')->exists();

            return [null, $official ? 'O WhatsApp oficial exige modelo aprovado: use a API BOB para o lembrete.' : 'Nenhum canal de WhatsApp ativo.'];
        }
        $local = $at->copy()->setTimezone((string) config('app.business_timezone', 'America/Sao_Paulo'));
        $first = explode(' ', trim($e->name))[0];
        $body = "Olá, {$first}! Lembrete do seu exame {$kind} no dia {$local->format('d/m/Y')} às {$local->format('H:i')}"
            .(! empty($row['place']) ? " em {$row['place']}" : '').'. Leve um documento com foto. Se não puder comparecer, responda esta mensagem.';
        // Na véspera; se o exame é antes disso, já
        $sendAt = $at->copy()->subDay();
        $sendAt = $sendAt->lt(now()) ? now() : $sendAt;
        $values = ['tenant_id' => $row['tenant_id'], 'contact_id' => $contactId, 'channel_id' => $channel->id, 'body' => $body,
            'send_at' => $sendAt->format('Y-m-d H:i:s'), 'status' => 'pending', 'updated_at' => now()];
        if ($pending) {
            DB::table('scheduled_messages')->where('id', $pending->id)->update($values);

            return [$pending->id, null];
        }
        $id = Schema::newId();
        DB::table('scheduled_messages')->insert($values + ['id' => $id, 'created_at' => now()]);

        return [$id, null];
    }

    /** Contato do funcionário (para a Agenda e o WhatsApp): o ligado a ele ou um pelo telefone. */
    private static function contactFor(object $e): ?string
    {
        if ($e->contact_id && DB::table('contacts')->where('id', $e->contact_id)->exists()) {
            return $e->contact_id;
        }
        $phone = preg_replace('/\D/', '', (string) $e->phone);
        if (strlen($phone) < 10) {
            return null;
        }
        if (strlen($phone) <= 11) {
            $phone = '55'.$phone;
        }
        $id = DB::table('contacts')->where('tenant_id', $e->tenant_id)->where('phone', $phone)->value('id');
        if (! $id) {
            $id = Schema::newId();
            DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $e->tenant_id, 'name' => $e->name, 'phone' => $phone, 'created_at' => now(), 'updated_at' => now()]);
        }
        DB::table('sst_employees')->where('id', $e->id)->update(['contact_id' => $id]);

        return $id;
    }

    private static function whatsappChannel(string $tenantId): ?object
    {
        foreach ([[WhatsappBobService::TYPE], ['evolution_go', 'zapi']] as $types) {
            $c = DB::table('channels')->where('tenant_id', $tenantId)->whereIn('type', $types)->where('status', 'active')
                ->orderByDesc('is_default')->orderBy('created_at')->first(['id']);
            if ($c) {
                return $c;
            }
        }

        return null;
    }
}
