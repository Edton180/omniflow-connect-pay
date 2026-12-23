<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Store;
use App\Services\Events\EventBus;
use App\Services\Flows\FlowRunner;
use App\Services\Sequences\SequenceService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Throwable;

/**
 * Habilidades do agente de IA (Agentes de IA › Habilidades): o que ele pode fazer na conversa além de
 * responder. A IA pede as ações no JSON da resposta ("actions") e aqui cada uma é conferida contra o
 * que a empresa liberou para o agente antes de rodar. Tudo fica no histórico (ai_agent_logs).
 */
class AgentSkills
{
    public const TYPES = ['tag', 'transfer', 'agent', 'close', 'crm', 'contact', 'contact_read', 'sequence', 'api', 'flow', 'mcp'];

    public const LABELS = [
        'tag' => 'Pôr e tirar etiquetas',
        'transfer' => 'Transferir para uma fila',
        'agent' => 'Passar para outro agente de IA',
        'close' => 'Concluir o atendimento',
        'crm' => 'Criar e mover card no CRM',
        'contact' => 'Alterar dados do contato',
        'contact_read' => 'Ler os dados do contato',
        'sequence' => 'Inscrever em sequência',
        'api' => 'Chamar API',
        'flow' => 'Iniciar fluxo do robô',
        'mcp' => 'Consultar servidor MCP',
    ];

    /** Ações que trazem dados: a IA recebe o resultado e responde de novo. */
    public const LOOKUPS = ['api', 'mcp'];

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
                'flow' => ['flow_ids' => $ids('flows', $s['flow_ids'] ?? [])],
                'api' => ['apis' => self::cleanApis($s['apis'] ?? [])],
                'mcp' => ['url' => self::url($s['url'] ?? ''), 'token' => mb_substr(trim((string) ($s['token'] ?? '')), 0, 500)],
                default => [],
            };
            if ($type === 'mcp' && $row['url'] === '') {
                throw new InvalidArgumentException('Informe o endereço (https://...) do servidor MCP.');
            }
            foreach (['queue_ids' => 'fila', 'agent_ids' => 'agente', 'column_ids' => 'etapa', 'sequence_ids' => 'sequência', 'flow_ids' => 'fluxo', 'apis' => 'API'] as $k => $what) {
                if (array_key_exists($k, $row) && ! $row[$k]) {
                    throw new InvalidArgumentException('Escolha pelo menos uma '.$what.' para a habilidade "'.self::LABELS[$type].'".');
                }
            }
            $out[$type] = $row;
        }

        return array_values($out);
    }

    private static function url(mixed $url): string
    {
        $url = trim((string) $url);

        return preg_match('#^https?://[^\s]+$#i', $url) ? mb_substr($url, 0, 500) : '';
    }

    private static function cleanApis(mixed $apis): array
    {
        $out = [];
        foreach (array_slice((array) $apis, 0, 10) as $a) {
            $name = trim((string) preg_replace('/[^a-z0-9_]+/', '_', mb_strtolower((string) ($a['name'] ?? ''))), '_');
            $url = self::url($a['url'] ?? '');
            if ($name === '' || $url === '' || isset($out[$name])) {
                continue;
            }
            $out[$name] = ['name' => mb_substr($name, 0, 40), 'description' => mb_substr(trim((string) ($a['description'] ?? '')), 0, 300),
                'method' => strtoupper((string) ($a['method'] ?? 'GET')) === 'POST' ? 'POST' : 'GET', 'url' => $url,
                'header_name' => mb_substr(trim((string) preg_replace('/[^A-Za-z0-9-]/', '', (string) ($a['header_name'] ?? ''))), 0, 60),
                'header_value' => mb_substr(trim((string) ($a['header_value'] ?? '')), 0, 500)];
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
                'flow' => '- {"type":"flow","flow_id":"id"}: inicia um fluxo do robô na conversa e você para de responder. Fluxos: '.$names('flows', $s['flow_ids']).'.'.$when,
                'api' => '- {"type":"api","name":"nome","params":{"campo":"valor"}}: consulta um sistema da empresa; você recebe a resposta e então responde ao cliente. APIs: '
                    .collect($s['apis'])->map(fn ($a) => "\"{$a['name']}\" ({$a['description']})")->implode(', ').'.'.$when,
                'mcp' => self::mcpPrompt($s, $when),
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
     * transfer (passou para fila), agent (id do novo agente), closed (concluído), flow (fluxo iniciado) e
     * data (resultados das consultas de API/MCP, para a IA responder com eles). $lookups = false ignora as consultas.
     *
     * @return array{transfer: bool, agent: ?string, closed: bool, flow: bool, done: list<string>, data: list<string>}
     */
    public static function run(array $agent, array $ticket, array $contact, array $actions, bool $lookups = true): array
    {
        $skills = self::byType($agent);
        $out = ['transfer' => false, 'agent' => null, 'closed' => false, 'flow' => false, 'done' => [], 'data' => []];
        foreach (array_slice($actions, 0, 10) as $a) {
            $type = (string) ($a['type'] ?? '');
            $s = $skills[$type] ?? null;
            if (! $lookups && in_array($type, self::LOOKUPS, true)) {
                continue;
            }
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
                    'flow' => self::flow($s, $ticket, $contact, (string) ($a['flow_id'] ?? ''), $out),
                    'api' => self::api($s, $ticket, $contact, (string) ($a['name'] ?? ''), is_array($a['params'] ?? null) ? $a['params'] : [], $out),
                    'mcp' => self::mcp($s, (string) ($a['tool'] ?? ''), is_array($a['arguments'] ?? null) ? $a['arguments'] : [], $out),
                };
                if ($summary !== null) {
                    $out['done'][] = $summary;
                    AgentLog::write($agent, $ticket, 'action', $summary, $a);
                }
            } catch (Throwable $e) {
                AgentLog::write($agent, $ticket, 'error', 'Falhou: '.self::LABELS[$type], ['action' => $a, 'error' => mb_substr($e->getMessage(), 0, 300)]);
                if (in_array($type, self::LOOKUPS, true)) {
                    $out['data'][] = self::LABELS[$type].' falhou: não foi possível consultar agora.';
                }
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

    private static function mcpPrompt(array $s, string $when): ?string
    {
        try {
            $tools = McpClient::tools($s['url'], (string) ($s['token'] ?? ''));
        } catch (Throwable) {
            return null;
        }
        if (! $tools) {
            return null;
        }

        return '- {"type":"mcp","tool":"nome","arguments":{}}: usa uma ferramenta do servidor MCP da empresa; você recebe o resultado e então responde ao cliente. Ferramentas: '
            .collect($tools)->map(fn ($t) => "\"{$t['name']}\" ({$t['description']}; argumentos: ".mb_substr((string) json_encode($t['schema']['properties'] ?? (object) [], JSON_UNESCAPED_UNICODE), 0, 400).')')->implode('; ').'.'.$when;
    }

    private static function flow(array $s, array $ticket, array $contact, string $id, array &$out): ?string
    {
        if (! in_array($id, $s['flow_ids'], true)) {
            throw new InvalidArgumentException('Fluxo fora da lista do agente.');
        }
        $channel = empty($ticket['channel_id']) ? null : Store::system()->find('channels', $ticket['channel_id']);
        if (! $channel || empty($contact['id'])) {
            return null;
        }
        DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->update(['is_ai_active' => false, 'reason' => 'flow', 'follow_up_at' => null, 'updated_at' => now()->utc()]);
        $out['flow'] = true;
        app(FlowRunner::class)->start($id, $channel, $ticket, $contact);

        return 'Iniciou o fluxo '.DB::table('flows')->where('id', $id)->value('name');
    }

    private static function api(array $s, array $ticket, array $contact, string $name, array $params, array &$out): string
    {
        $api = collect($s['apis'])->firstWhere('name', $name);
        if (! $api) {
            throw new InvalidArgumentException('API fora da lista do agente.');
        }
        if (! EventBus::allowedUrl($api['url'])) {
            throw new InvalidArgumentException('Endereço da API não permitido.');
        }
        $params = array_map(fn ($v) => is_scalar($v) ? mb_substr((string) $v, 0, 300) : null, array_slice($params, 0, 20, true));
        $http = Http::timeout(15)->withOptions(['allow_redirects' => false])->withHeaders(['User-Agent' => 'OmniFlow-AI/1.0']
            + ($api['header_name'] !== '' ? [$api['header_name'] => $api['header_value']] : []));
        $res = $api['method'] === 'POST'
            ? $http->post($api['url'], ['params' => $params, 'ticket_id' => $ticket['id'], 'contact' => ['id' => $contact['id'] ?? null, 'name' => $contact['name'] ?? null, 'phone' => $contact['phone'] ?? null]])
            : $http->get($api['url'], $params);
        if (! $res->successful()) {
            throw new InvalidArgumentException('A API respondeu '.$res->status().'.');
        }
        $out['data'][] = "Resposta da API {$name}: ".mb_substr($res->body(), 0, 3000);

        return "Consultou a API {$name}";
    }

    private static function mcp(array $s, string $tool, array $arguments, array &$out): string
    {
        if ($tool === '' || ! collect(McpClient::tools($s['url'], (string) ($s['token'] ?? '')))->firstWhere('name', $tool)) {
            throw new InvalidArgumentException('Ferramenta MCP desconhecida.');
        }
        $out['data'][] = "Resultado da ferramenta {$tool}: ".McpClient::call($s['url'], (string) ($s['token'] ?? ''), $tool, $arguments);

        return "Usou a ferramenta MCP {$tool}";
    }
}
