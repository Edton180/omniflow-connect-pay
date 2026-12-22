<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Crm;

use App\Data\DataException;
use App\Data\Schema;
use App\Services\Sequences\SequenceService;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Automações por etapa do CRM: ao entrar na etapa o card dispara mensagem, sequência, tarefa ou
 * etiqueta; parado na etapa sem resposta do cliente, recebe o follow-up configurado.
 * Mensagens entram em "Mensagens agendadas" (mesmo envio, mesmas regras do canal).
 */
class CrmAutomations
{
    public const TYPES = ['message', 'sequence', 'task', 'tag'];

    public const MAX_ACTIONS = 10;

    /** Confere e limpa a lista de automações e o follow-up de uma etapa. */
    public static function validate(array $changes, string $tenant): array
    {
        if (array_key_exists('automations', $changes)) {
            $raw = $changes['automations'];
            $list = is_string($raw) ? json_decode($raw, true) : $raw;
            if ($list !== null && ! is_array($list)) {
                throw new DataException('Automações inválidas.', 422, 'invalid_automations');
            }
            $clean = [];
            foreach (array_slice(array_values($list ?? []), 0, self::MAX_ACTIONS) as $a) {
                $type = $a['type'] ?? '';
                if (! in_array($type, self::TYPES, true)) {
                    throw new DataException('Tipo de automação inválido.', 422, 'invalid_automation');
                }
                $item = match ($type) {
                    'message' => ['type' => $type, 'text' => trim((string) ($a['text'] ?? ''))],
                    'sequence' => ['type' => $type, 'sequence_id' => (string) ($a['sequence_id'] ?? '')],
                    'task' => ['type' => $type, 'title' => trim((string) ($a['title'] ?? '')), 'days' => max(0, min(365, (int) ($a['days'] ?? 0)))],
                    'tag' => ['type' => $type, 'tag' => trim((string) ($a['tag'] ?? ''))],
                };
                if (in_array('', $item, true)) {
                    throw new DataException('Preencha a automação por completo.', 422, 'incomplete_automation');
                }
                if ($type === 'sequence' && ! DB::table('sequences')->where('id', $item['sequence_id'])->where('tenant_id', $tenant)->exists()) {
                    throw new DataException('Sequência não encontrada.', 422, 'invalid_sequence');
                }
                $clean[] = $item;
            }
            $changes['automations'] = $clean ? json_encode($clean, JSON_UNESCAPED_UNICODE) : null;
        }
        if (array_key_exists('follow_up_days', $changes) && $changes['follow_up_days'] !== null) {
            $days = (int) $changes['follow_up_days'];
            if ($days < 1 || $days > 90) {
                throw new DataException('O follow-up vai de 1 a 90 dias.', 422, 'invalid_follow_up');
            }
            $changes['follow_up_days'] = $days;
        }

        return $changes;
    }

    /** Card entrou numa etapa (criado nela ou movido para ela). */
    public static function onStageEnter(array $lead, ?string $fromColumn): void
    {
        $contactId = $lead['contact_id'] ?? null;
        // Sequências da etapa anterior param sempre (mesmo com o card fechado): o cliente mudou de momento
        if ($fromColumn && $contactId) {
            self::stopSequences($fromColumn, $contactId);
        }
        if (($lead['status'] ?? 'open') !== 'open' || ! empty($lead['deleted_at'])) {
            return;
        }
        foreach (self::actions((string) $lead['column_id']) as $a) {
            try {
                match ($a['type']) {
                    'message' => $contactId && self::queueMessage($lead, $a['text']),
                    'sequence' => $contactId && app(SequenceService::class)->enroll($a['sequence_id'], [$contactId], 'crm'),
                    'task' => DB::table('tasks')->insert(['id' => Schema::newId(), 'tenant_id' => $lead['tenant_id'], 'title' => $a['title'],
                        'description' => 'Criada pela etapa do CRM ('.($lead['name'] ?? '').')', 'due_at' => now()->addDays($a['days']),
                        'status' => 'pending', 'priority' => 'medium', 'contact_id' => $contactId, 'lead_id' => $lead['id'], 'created_at' => now(), 'updated_at' => now()]),
                    'tag' => $contactId && self::tag($contactId, $a['tag']),
                };
            } catch (Throwable $e) {
                report($e); // uma automação com problema não impede as outras nem a mudança do card
            }
        }
    }

    /**
     * Follow-up: card aberto parado na etapa há N dias, sem mensagem do cliente desde que entrou,
     * recebe a mensagem da etapa uma vez (até mudar de etapa).
     */
    public static function followUps(): int
    {
        $sent = 0;
        foreach (DB::table('crm_columns')->where('follow_up_days', '>', 0)->whereNotNull('follow_up_message')->get() as $col) {
            $leads = DB::table('crm_leads')->where('column_id', $col->id)->where('status', 'open')->whereNull('deleted_at')
                ->whereNull('follow_up_at')->whereNotNull('contact_id')
                ->where('stage_entered_at', '<', now()->subDays((int) $col->follow_up_days))
                ->whereNotExists(fn ($q) => $q->from('messages')->whereColumn('messages.contact_id', 'crm_leads.contact_id')
                    ->where('messages.is_from_contact', true)->whereColumn('messages.created_at', '>', 'crm_leads.stage_entered_at'))
                ->limit(200)->get();
            foreach ($leads as $lead) {
                // Marca antes de enfileirar: duas rodadas ao mesmo tempo não mandam duas vezes
                if (DB::table('crm_leads')->where('id', $lead->id)->whereNull('follow_up_at')->update(['follow_up_at' => now()]) === 0) {
                    continue;
                }
                $sent += self::queueMessage((array) $lead, (string) $col->follow_up_message) ? 1 : 0;
            }
        }

        return $sent;
    }

    /** Tira o contato das sequências que a etapa iniciou (card saiu dela, foi fechado ou foi para a lixeira). */
    public static function stopSequences(string $columnId, string $contactId): void
    {
        $ids = array_filter(array_column(self::actions($columnId), 'sequence_id'));
        if ($ids) {
            DB::table('sequence_enrollments')->where('contact_id', $contactId)->where('source', 'crm')->where('status', 'active')
                ->whereIn('sequence_id', $ids)->update(['status' => 'removed', 'updated_at' => now()]);
        }
    }

    private static function actions(string $columnId): array
    {
        $raw = DB::table('crm_columns')->where('id', $columnId)->value('automations');

        return is_string($raw) ? (json_decode($raw, true) ?: []) : [];
    }

    /** Mensagem pelo canal da conversa do card ou da última conversa do contato. */
    private static function queueMessage(array $lead, string $text): bool
    {
        $channel = null;
        if (! empty($lead['ticket_id'])) {
            $channel = DB::table('tickets')->where('id', $lead['ticket_id'])->value('channel_id');
        }
        $channel ??= DB::table('tickets')->where('contact_id', $lead['contact_id'])->whereNotNull('channel_id')->orderByDesc('created_at')->value('channel_id');
        if (! $channel) {
            return false; // contato sem conversa: não há por onde mandar
        }
        DB::table('scheduled_messages')->insert(['id' => Schema::newId(), 'tenant_id' => $lead['tenant_id'], 'contact_id' => $lead['contact_id'],
            'channel_id' => $channel, 'lead_id' => $lead['id'], 'body' => $text, 'send_at' => now(), 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);

        return true;
    }

    private static function tag(string $contactId, string $tag): bool
    {
        $raw = DB::table('contacts')->where('id', $contactId)->value('tags');
        $tags = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
        if (in_array($tag, $tags, true)) {
            return false;
        }
        $tags[] = $tag;

        return (bool) DB::table('contacts')->where('id', $contactId)->update(['tags' => json_encode($tags, JSON_UNESCAPED_UNICODE)]);
    }
}
