<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Store;
use App\Services\Sequences\SequenceService;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Throwable;

/**
 * Habilidades do agente de IA (Agentes de IA › Habilidades): o que ele pode fazer na conversa além de
 * responder. A IA pede as ações no JSON da resposta ("actions") e aqui cada uma é conferida contra o
 * que a empresa liberou para o agente antes de rodar. Tudo fica no histórico (ai_agent_logs).
 */
class AgentSkills
{
    public const TYPES = ['tag', 'transfer', 'agent', 'close', 'crm', 'contact', 'contact_read', 'sequence'];

    public const LABELS = [
        'tag' => 'Pôr e tirar etiquetas',
        'transfer' => 'Transferir para uma fila',
        'agent' => 'Passar para outro agente de IA',
        'close' => 'Concluir o atendimento',
        'crm' => 'Criar e mover card no CRM',
        'contact' => 'Alterar dados do contato',
        'contact_read' => 'Ler os dados do contato',
        'sequence' => 'Inscrever em sequência',
    ];

    /** Confere e limpa as habilidades antes de gravar o agente. */
    public static function clean(string $tenantId, mixed $skills): array
    {
        $out = [];
        $ids = fn (string $table, mixed $v) => array_values(array_filter(array_map('strval', (array) $v),
            fn ($id) => DB::table($table)->where('id', $id)->where('tenant_id', $tenantId)->exists()));
        foreach ((array) $skills as $s) {
            $type = (string) ($s['type'] ?? '');
            if (! in_array($type, self::TYPES, true) || isset($out[$type])) {
                continue;
            }
            $row = ['type' => $type, 'when' => mb_substr(trim((string) ($s['when'] ?? '')), 0, 500)];
            $row += match ($type) {
                'transfer' => ['queue_ids' => $ids('queues', $s['queue_ids'] ?? [])],
                'agent' => ['agent_ids' => $ids('ai_agents', $s['agent_ids'] ?? [])],
                'crm' => ['column_ids' => array_values(array_filter(array_map('strval', (array) ($s['column_ids'] ?? [])),
                    fn ($id) => DB::table('crm_columns')->where('id', $id)->where('tenant_id', $tenantId)->exists()))],
                'sequence' => ['sequence_ids' => $ids('sequences', $s['sequence_ids'] ?? [])],
                default => [],
            };
            foreach (['queue_ids' => 'fila', 'agent_ids' => 'agente', 'column_ids' => 'etapa', 'sequence_ids' => 'sequência'] as $k => $what) {
                if (array_key_exists($k, $row) && ! $row[$k]) {
                    throw new InvalidArgumentException('Escolha pelo menos uma '.$what.' para a habilidade "'.self::LABELS[$type].'".');
                }
            }
            $out[$type] = $row;
        }

        return array_values($out);
    }

    /** Texto para o prompt: o que o agente pode fazer e como pedir. */
    public static function prompt(array $agent, array $ticket, array $contact): string
    {
        $skills = self::byType($agent);
        if (! $skills) {
            return '';
        }
        $names = fn (string $table, array $ids, string $col = 'name') => DB::table($table)->whereIn('id', $ids)->pluck($col, 'id')
            ->map(fn ($n, $id) => "\"{$id}\" ({$n})")->implode(', ');
        $lines = [];
        foreach ($skills as $type => $s) {
            $when = $s['when'] !== '' ? " Quando usar: {$s['when']}" : '';
            $lines[] = match ($type) {
                'tag' => '- {"type":"tag","add":["etiqueta"],"remove":["etiqueta"]}: põe ou tira etiquetas do contato.'.$when,
                'transfer' => '- {"type":"transfer","queue_id":"id"}: passa a conversa para uma fila de atendentes e você para de responder. Filas: '.$names('queues', $s['queue_ids']).'.'.$when,
                'agent' => '- {"type":"agent","agent_id":"id"}: passa a conversa para outro agente de IA, que responde a partir da próxima mensagem. Agentes: '.$names('ai_agents', $s['agent_ids']).'.'.$when,
                'close' => '- {"type":"close","reason":"motivo"}: conclui o atendimento quando o assunto foi resolvido.'.$when,
                'crm' => '- {"type":"crm","column_id":"id","value":0,"title":"nome do negócio"}: cria o card do cliente no CRM ou move o card dele para a etapa. Etapas: '.$names('crm_columns', $s['column_ids']).'.'.$when,
                'contact' => '- {"type":"contact","name":"nome","email":"e-mail","fields":{"campo":"valor"}}: grava dados que o cliente informou.'.$when,
                'sequence' => '- {"type":"sequence","sequence_id":"id"}: inscreve o cliente numa sequência de mensagens. Sequências: '.$names('sequences', $s['sequence_ids']).'.'.$when,
                default => null,
            };
        }
        $text = '';
        if ($lines = array_filter($lines)) {
            $text .= "\n\nVocê pode executar ações pedindo no campo \"actions\" do JSON (lista, pode ficar vazia). Use só os ids abaixo:\n".implode("\n", $lines);
        }
        if (isset($skills['contact_read'])) {
            $c = DB::table('contacts')->where('id', $contact['id'] ?? '')->first(['name', 'phone', 'email', 'tags', 'custom_fields', 'birth_date']);
            $lead = empty($ticket['contact_id']) ? null : DB::table('crm_leads as l')->join('crm_columns as c', 'c.id', '=', 'l.column_id')
                ->where('l.contact_id', $ticket['contact_id'])->whereNull('l.deleted_at')->orderByDesc('l.updated_at')->first(['l.value', 'l.status', 'c.name']);
            if ($c) {
                $text .= "\n\nDados do cliente (só use para ajudar o próprio cliente): ".json_encode(array_filter([
                    'nome' => $c->name, 'telefone' => $c->phone, 'email' => $c->email, 'etiquetas' => json_decode((string) $c->tags, true) ?: null,
                    'campos' => json_decode((string) $c->custom_fields, true) ?: null, 'aniversario' => $c->birth_date,
                    'negocio_no_crm' => $lead ? ['etapa' => $lead->name, 'valor' => (float) $lead->value, 'situacao' => $lead->status] : null,
                ]), JSON_UNESCAPED_UNICODE);
            }
        }

        return $text;
    }

    /**
     * Roda as ações pedidas pela IA. Retorna o que aconteceu com a conversa:
     * transfer (passou para fila), agent (id do novo agente), closed (concluído).
     *
     * @return array{transfer: bool, agent: ?string, closed: bool, done: list<string>}
     */
    public static function run(array $agent, array $ticket, array $contact, array $actions): array
    {
        $skills = self::byType($agent);
        $out = ['transfer' => false, 'agent' => null, 'closed' => false, 'done' => []];
        foreach (array_slice($actions, 0, 10) as $a) {
            $type = (string) ($a['type'] ?? '');
            $s = $skills[$type] ?? null;
            if (! $s || $type === 'contact_read') {
                AgentLog::write($agent, $ticket, 'blocked', "Ação \"{$type}\" não liberada para o agente", $a);

                continue;
            }
            try {
                $summary = match ($type) {
                    'tag' => self::tag($contact, (array) ($a['add'] ?? []), (array) ($a['remove'] ?? [])),
                    'transfer' => self::transfer($s, $ticket, (string) ($a['queue_id'] ?? ''), $out),
                    'agent' => self::toAgent($s, $ticket, (string) ($a['agent_id'] ?? ''), $out),
                    'close' => self::close($ticket, (string) ($a['reason'] ?? ''), $out),
                    'crm' => self::crm($s, $ticket, $contact, $a),
                    'contact' => self::contact($contact, $a),
                    'sequence' => self::sequence($s, $contact, (string) ($a['sequence_id'] ?? '')),
                };
                if ($summary !== null) {
                    $out['done'][] = $summary;
                    AgentLog::write($agent, $ticket, 'action', $summary, $a);
                }
            } catch (Throwable $e) {
                AgentLog::write($agent, $ticket, 'error', 'Falhou: '.self::LABELS[$type], ['action' => $a, 'error' => mb_substr($e->getMessage(), 0, 300)]);
            }
        }

        return $out;
    }

    /** @return array<string, array> */
    private static function byType(array $agent): array
    {
        $skills = is_array($agent['skills'] ?? null) ? $agent['skills'] : (json_decode((string) ($agent['skills'] ?? ''), true) ?: []);

        return collect($skills)->keyBy('type')->all();
    }

    private static function tag(array $contact, array $add, array $remove): ?string
    {
        if (empty($contact['id'])) {
            return null;
        }
        $clean = fn (array $l) => array_values(array_filter(array_map(fn ($t) => mb_substr(trim((string) $t), 0, 60), $l)));
        $add = $clean($add);
        $remove = $clean($remove);
        $tags = json_decode((string) DB::table('contacts')->where('id', $contact['id'])->value('tags'), true) ?: [];
        $new = array_values(array_unique(array_diff(array_merge($tags, $add), $remove)));
        if ($new === $tags) {
            return null;
        }
        Store::system()->update('contacts', $contact['id'], ['tags' => $new]);

        return trim(($add ? 'Pôs etiqueta '.implode(', ', $add) : '').($add && $remove ? '; ' : '').($remove ? 'tirou '.implode(', ', $remove) : ''));
    }

    private static function transfer(array $s, array $ticket, string $queueId, array &$out): string
    {
        if (! in_array($queueId, $s['queue_ids'], true)) {
            throw new InvalidArgumentException('Fila fora da lista do agente.');
        }
        Store::system()->update('tickets', $ticket['id'], ['queue_id' => $queueId]);
        $out['transfer'] = true;

        return 'Transferiu para a fila '.DB::table('queues')->where('id', $queueId)->value('name');
    }

    private static function toAgent(array $s, array $ticket, string $agentId, array &$out): string
    {
        if (! in_array($agentId, $s['agent_ids'], true)) {
            throw new InvalidArgumentException('Agente fora da lista.');
        }
        DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->update(['agent_id' => $agentId, 'ai_replies' => 0, 'updated_at' => now()->utc()]);
        $out['agent'] = $agentId;

        return 'Passou para o agente '.DB::table('ai_agents')->where('id', $agentId)->value('name');
    }

    private static function close(array $ticket, string $reason, array &$out): string
    {
        $reason = mb_substr(trim($reason), 0, 200) ?: 'Resolvido pelo agente de IA';
        Store::system()->update('tickets', $ticket['id'], ['status' => 'closed', 'close_reason' => $reason, 'closed_at' => now()->utc()]);
        $out['closed'] = true;

        return 'Concluiu o atendimento: '.$reason;
    }

    private static function crm(array $s, array $ticket, array $contact, array $a): string
    {
        $col = (string) ($a['column_id'] ?? '');
        if (! in_array($col, $s['column_ids'], true)) {
            throw new InvalidArgumentException('Etapa fora da lista do agente.');
        }
        $lead = DB::table('crm_leads')->where('tenant_id', $ticket['tenant_id'])->whereNull('deleted_at')->where('status', 'open')
            ->where(fn ($q) => $q->where('ticket_id', $ticket['id'])->orWhere('contact_id', $contact['id'] ?? '-'))->orderByDesc('updated_at')->first();
        $values = array_filter(['column_id' => $col, 'value' => isset($a['value']) && is_numeric($a['value']) ? (float) $a['value'] : null], fn ($v) => $v !== null);
        $stage = DB::table('crm_columns')->where('id', $col)->value('name');
        if ($lead) {
            Store::system()->update('crm_leads', $lead->id, $values);

            return "Moveu o card para {$stage}";
        }
        Store::system()->insert('crm_leads', $values + ['tenant_id' => $ticket['tenant_id'], 'contact_id' => $contact['id'] ?? null, 'ticket_id' => $ticket['id'],
            'name' => mb_substr(trim((string) ($a['title'] ?? '')) ?: (string) ($contact['name'] ?? 'Cliente'), 0, 120),
            'phone' => $contact['phone'] ?? null, 'position' => 0]);

        return "Criou card em {$stage}";
    }

    private static function contact(array $contact, array $a): ?string
    {
        if (empty($contact['id'])) {
            return null;
        }
        $changes = [];
        if (($n = trim((string) ($a['name'] ?? ''))) !== '') {
            $changes['name'] = mb_substr($n, 0, 120);
        }
        if (($e = trim((string) ($a['email'] ?? ''))) !== '' && filter_var($e, FILTER_VALIDATE_EMAIL)) {
            $changes['email'] = mb_strtolower($e);
        }
        if (is_array($a['fields'] ?? null) && $a['fields']) {
            $cur = json_decode((string) DB::table('contacts')->where('id', $contact['id'])->value('custom_fields'), true) ?: [];
            foreach (array_slice($a['fields'], 0, 20, true) as $k => $v) {
                if (is_scalar($v) && ($k = mb_substr(trim((string) $k), 0, 60)) !== '') {
                    $cur[$k] = mb_substr((string) $v, 0, 500);
                }
            }
            $changes['custom_fields'] = $cur;
        }
        if (! $changes) {
            return null;
        }
        Store::system()->update('contacts', $contact['id'], $changes);

        return 'Atualizou o contato ('.implode(', ', array_map(fn ($k) => ['name' => 'nome', 'email' => 'e-mail', 'custom_fields' => 'campos'][$k], array_keys($changes))).')';
    }

    private static function sequence(array $s, array $contact, string $id): ?string
    {
        if (! in_array($id, $s['sequence_ids'], true)) {
            throw new InvalidArgumentException('Sequência fora da lista do agente.');
        }
        if (empty($contact['id']) || ! app(SequenceService::class)->enroll($id, [$contact['id']], 'ai')) {
            return null;
        }

        return 'Inscreveu na sequência '.DB::table('sequences')->where('id', $id)->value('name');
    }
}
