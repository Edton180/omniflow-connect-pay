<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Crm\CrmRules;
use App\Support\Audit;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Throwable;

/**
 * Assistente de configuração (Administração › Assistente de configuração): o administrador
 * pede em linguagem natural ("monte o atendimento da minha pizzaria") e a IA da própria
 * empresa (qualquer provedor cadastrado em Chatbot › Provedores de IA) devolve um plano de
 * ações. Nada muda antes do administrador conferir e aplicar o plano; cada ação é validada
 * de novo ao aplicar e gravada com o usuário que pediu (Store::as + auditoria).
 *
 * As ações só criam ou ajustam configurações; nenhuma apaga nada.
 */
class SetupAssistant
{
    public const MAX_ACTIONS = 40;

    /** Ações que o assistente pode propor: tipo => [o que faz, parâmetros]. */
    public const ACTIONS = [
        'create_queue' => ['Cria uma fila de atendimento (setor)', '{"name": "Vendas", "description": "opcional", "color": "#hex opcional", "sla_minutes": 30}'],
        'create_crm_column' => ['Cria uma etapa (coluna) no funil do CRM, no fim', '{"name": "Proposta enviada", "color": "#hex opcional"}'],
        'create_crm_lead' => ['Cria um negócio no CRM', '{"name": "Cliente ou negócio", "phone": "opcional", "email": "opcional", "value": 1500.0, "column": "nome da etapa (opcional; padrão a primeira)", "notes": "opcional"}'],
        'create_quick_reply' => ['Cria uma resposta rápida para os atendentes', '{"shortcut": "pix", "message": "texto"}'],
        'create_knowledge' => ['Adiciona item à base de conhecimento que a IA usa para responder clientes', '{"type": "faq|document|instruction|example", "question": "só faq", "answer": "só faq", "title": "outros tipos", "content": "outros tipos", "category": "opcional"}'],
        'create_intent' => ['Cria uma intenção do chatbot (responder ou transferir)', '{"name": "horario", "examples": ["que horas abre"], "response": "texto", "action": "respond|transfer"}'],
        'update_chatbot' => ['Ajusta o chatbot da empresa (só os campos informados)', '{"welcome_message": "...", "transfer_message": "...", "fallback_message": "...", "personality_prompt": "...", "suggestions_tone": "professional|formal|casual|technical", "is_active": true}'],
        'create_ai_agent' => ['Cria um agente de IA que atende clientes nos canais (fica desligado até o administrador ligar)', '{"name": "Luna", "instructions": "como atender", "handoff_queue": "nome da fila (opcional)", "max_replies": 10, "temperature": 0.4}'],
        'create_contact_field' => ['Cria um campo personalizado no cadastro de contatos', '{"label": "CPF", "type": "text|number|date|select|boolean|email|phone", "options": ["só para select"], "required": false}'],
        'create_contact' => ['Cadastra um contato', '{"name": "Maria", "phone": "5511999990000", "email": "opcional", "tags": ["vip"]}'],
        'create_product' => ['Cadastra um produto ou serviço', '{"name": "Pizza grande", "unit_price": 59.9, "description": "opcional", "category": "opcional", "product_type": "product|service"}'],
        'create_task' => ['Cria uma tarefa', '{"title": "Ligar para fornecedor", "description": "opcional", "due_at": "AAAA-MM-DD HH:MM (opcional)", "priority": "low|medium|high"}'],
    ];

    /** Consultas feitas na hora (não mudam nada). */
    public const LOOKUPS = [
        'find_contact' => ['Procura contatos por nome, telefone ou e-mail', '{"query": "maria"}'],
        'find_lead' => ['Procura negócios no CRM pelo nome, telefone ou e-mail', '{"query": "maria"}'],
    ];

    private const KB_TYPES = ['faq', 'document', 'instruction', 'example'];

    private const FIELD_TYPES = ['text', 'number', 'date', 'select', 'boolean', 'email', 'phone'];

    private const TONES = ['professional', 'formal', 'casual', 'technical'];

    private const PRIORITIES = ['low', 'medium', 'high'];

    public function __construct(private readonly AiProviders $ai) {}

    /**
     * Lê o pedido e devolve a resposta da IA, o plano (ainda não aplicado) e o resultado das consultas.
     *
     * @param  list<array{role: string, text: string}>  $history
     * @return array{reply: string, actions: list<array{type: string, params: array, summary: string}>, lookups: list<array>, rejected: list<string>, provider: string, model: string}
     */
    public function plan(string $tenantId, Viewer $viewer, string $message, array $history = []): array
    {
        $message = trim($message);
        if ($message === '') {
            throw new InvalidArgumentException('Escreva o que você quer configurar.');
        }
        $settings = array_filter((array) (DB::table('chatbot_settings')->where('tenant_id', $tenantId)->first() ?? []), fn ($v) => $v !== null);
        $chain = $this->ai->chain($tenantId, ($settings['default_model'] ?? null) ?: null, ($settings['ai_provider'] ?? null) ?: null);

        $conversation = collect($history)->take(-12)->map(fn ($m) => (($m['role'] ?? '') === 'assistant' ? 'Assistente' : 'Administrador').': '.mb_substr((string) ($m['text'] ?? ''), 0, 2000))->implode("\n");
        $user = ($conversation !== '' ? "Conversa até agora:\n{$conversation}\n\n" : '')."Pedido do administrador: {$message}";

        $res = $this->ai->withFallback($chain, $this->systemPrompt($tenantId), $user, 4000, 0.2);
        $parsed = self::parseJson($res['text']);
        if (! is_array($parsed)) {
            return ['reply' => trim($res['text']), 'actions' => [], 'lookups' => [], 'rejected' => [], 'provider' => $res['provider'], 'model' => $res['model']];
        }

        $actions = [];
        $lookups = [];
        $rejected = [];
        foreach (array_slice((array) ($parsed['actions'] ?? []), 0, self::MAX_ACTIONS * 2) as $raw) {
            $type = is_array($raw) ? (string) ($raw['type'] ?? '') : '';
            $params = is_array($raw) && is_array($raw['params'] ?? null) ? $raw['params'] : [];
            try {
                if (isset(self::LOOKUPS[$type])) {
                    $lookups[] = $this->lookup($tenantId, $viewer, $type, $params);

                    continue;
                }
                if (count($actions) >= self::MAX_ACTIONS) {
                    $rejected[] = 'Plano muito grande: peça o restante numa próxima mensagem.';
                    break;
                }
                $actions[] = $this->normalize($tenantId, $type, $params);
            } catch (InvalidArgumentException $e) {
                $rejected[] = $e->getMessage();
            }
        }

        return [
            'reply' => trim((string) ($parsed['reply'] ?? '')),
            'actions' => $actions,
            'lookups' => $lookups,
            'rejected' => array_values(array_unique($rejected)),
            'provider' => $res['provider'],
            'model' => $res['model'],
        ];
    }

    /**
     * Aplica as ações conferidas pelo administrador, uma a uma (uma falha não impede as outras).
     *
     * @return list<array{type: string, summary: string, status: string, message?: string}>
     */
    public function apply(string $tenantId, Viewer $viewer, array $actions, string $request = ''): array
    {
        if (count($actions) > self::MAX_ACTIONS) {
            throw new InvalidArgumentException('No máximo '.self::MAX_ACTIONS.' ações por vez.');
        }
        $results = [];
        foreach ($actions as $raw) {
            $type = is_array($raw) ? (string) ($raw['type'] ?? '') : '';
            $summary = $type;
            try {
                $a = $this->normalize($tenantId, $type, is_array($raw['params'] ?? null) ? $raw['params'] : []);
                $summary = $a['summary'];
                $results[] = ['type' => $type, 'summary' => $summary] + $this->execute($tenantId, $viewer, $type, $a['params']);
            } catch (Throwable $e) {
                $results[] = ['type' => $type, 'summary' => $summary, 'status' => 'error', 'message' => $e instanceof InvalidArgumentException ? $e->getMessage() : 'Não foi possível aplicar: '.mb_substr($e->getMessage(), 0, 200)];
            }
        }
        Audit::log('AI_SETUP', ['request' => mb_substr($request, 0, 2000), 'results' => $results], 'setup_assistant', null, $tenantId, $viewer->id);

        return $results;
    }

    /** Confere e limpa uma ação. @return array{type: string, params: array, summary: string} */
    public function normalize(string $tenantId, string $type, array $p): array
    {
        if (! isset(self::ACTIONS[$type])) {
            throw new InvalidArgumentException("Ação desconhecida ignorada: {$type}.");
        }
        $s = fn (string $k, int $max = 255) => mb_substr(trim((string) (is_scalar($p[$k] ?? null) ? $p[$k] : '')), 0, $max);
        $need = function (string $value, string $what) use ($type) {
            if ($value === '') {
                throw new InvalidArgumentException("Ação {$type} sem {$what}.");
            }

            return $value;
        };
        $color = fn () => preg_match('/^#[0-9a-fA-F]{6}$/', $s('color')) ? strtoupper($s('color')) : null;

        [$params, $summary] = match ($type) {
            'create_queue' => (function () use ($s, $need, $color, $p) {
                $name = $need($s('name', 120), 'nome');
                $sla = isset($p['sla_minutes']) && is_numeric($p['sla_minutes']) ? max(1, min(10080, (int) $p['sla_minutes'])) : null;

                return [['name' => $name, 'description' => $s('description', 500) ?: null, 'color' => $color(), 'sla_minutes' => $sla], "Criar a fila \"{$name}\""];
            })(),
            'create_crm_column' => (function () use ($s, $need, $color) {
                $name = $need($s('name', 120), 'nome');

                return [['name' => $name, 'color' => $color()], "Criar a etapa \"{$name}\" no CRM"];
            })(),
            'create_crm_lead' => (function () use ($s, $need, $p) {
                $name = $need($s('name', 200), 'nome');
                $value = isset($p['value']) && is_numeric($p['value']) ? round(max(0, (float) $p['value']), 2) : null;

                return [['name' => $name, 'phone' => self::digits($s('phone', 40)), 'email' => self::email($s('email', 200)), 'value' => $value, 'column' => $s('column', 120) ?: null, 'notes' => $s('notes', 2000) ?: null],
                    "Criar o negócio \"{$name}\" no CRM".($value ? ' (R$ '.number_format($value, 2, ',', '.').')' : '')];
            })(),
            'create_quick_reply' => (function () use ($s, $need) {
                $shortcut = $need(ltrim(preg_replace('/\s+/', '-', $s('shortcut', 60)), '/'), 'atalho');
                $message = $need($s('message', 4000), 'mensagem');

                return [['shortcut' => $shortcut, 'message' => $message], "Criar a resposta rápida /{$shortcut}"];
            })(),
            'create_knowledge' => (function () use ($s, $need) {
                $kind = in_array($s('type'), self::KB_TYPES, true) ? $s('type') : 'document';
                if ($kind === 'faq') {
                    $q = $need($s('question', 1000), 'pergunta');

                    return [['type' => 'faq', 'question' => $q, 'answer' => $need($s('answer', 4000), 'resposta'), 'category' => $s('category', 100) ?: null], "Adicionar à base de conhecimento a pergunta \"{$q}\""];
                }
                $title = $need($s('title', 200), 'título');

                return [['type' => $kind, 'title' => $title, 'content' => $need($s('content', 8000), 'conteúdo'), 'category' => $s('category', 100) ?: null], "Adicionar à base de conhecimento \"{$title}\""];
            })(),
            'create_intent' => (function () use ($s, $need, $p) {
                $name = $need($s('name', 100), 'nome');
                $examples = array_values(array_filter(array_map(fn ($e) => mb_substr(trim((string) $e), 0, 200), array_filter((array) ($p['examples'] ?? []), 'is_scalar'))));
                if (! $examples) {
                    throw new InvalidArgumentException("Intenção \"{$name}\" sem exemplos de frases.");
                }
                $action = $s('action') === 'transfer' ? 'transfer' : 'respond';

                return [['name' => $name, 'examples' => array_slice($examples, 0, 20), 'response' => $s('response', 2000) ?: null, 'action' => $action],
                    "Criar a intenção do chatbot \"{$name}\"".($action === 'transfer' ? ' (transfere para atendente)' : '')];
            })(),
            'update_chatbot' => (function () use ($s, $p) {
                $values = [];
                foreach (['welcome_message', 'transfer_message', 'fallback_message'] as $k) {
                    if ($s($k, 2000) !== '') {
                        $values[$k] = $s($k, 2000);
                    }
                }
                if ($s('personality_prompt', 4000) !== '') {
                    $values['personality_prompt'] = $s('personality_prompt', 4000);
                }
                if (in_array($s('suggestions_tone'), self::TONES, true)) {
                    $values['suggestions_tone'] = $s('suggestions_tone');
                }
                if (isset($p['is_active']) && is_bool($p['is_active'])) {
                    $values['is_active'] = $p['is_active'];
                }
                if (! $values) {
                    throw new InvalidArgumentException('Ajuste do chatbot sem nenhum campo.');
                }
                $labels = ['welcome_message' => 'boas-vindas', 'transfer_message' => 'mensagem de transferência', 'fallback_message' => 'mensagem quando não entende',
                    'personality_prompt' => 'personalidade', 'suggestions_tone' => 'tom das sugestões', 'is_active' => ($values['is_active'] ?? false) ? 'ligar o chatbot' : 'desligar o chatbot'];

                return [$values, 'Ajustar o chatbot: '.implode(', ', array_map(fn ($k) => $labels[$k], array_keys($values)))];
            })(),
            'create_ai_agent' => (function () use ($s, $need, $p) {
                $name = $need($s('name', 120), 'nome');

                return [['name' => $name, 'instructions' => $s('instructions', 8000) ?: null, 'handoff_queue' => $s('handoff_queue', 120) ?: null,
                    'max_replies' => isset($p['max_replies']) && is_numeric($p['max_replies']) ? max(1, min(100, (int) $p['max_replies'])) : 10,
                    'temperature' => isset($p['temperature']) && is_numeric($p['temperature']) ? max(0, min(1, (float) $p['temperature'])) : 0.4],
                    "Criar o agente de IA \"{$name}\" (desligado até você ligar)"];
            })(),
            'create_contact_field' => (function () use ($s, $need, $p) {
                $label = $need($s('label', 100), 'nome');
                $kind = in_array($s('type'), self::FIELD_TYPES, true) ? $s('type') : 'text';
                $options = $kind === 'select' ? array_values(array_filter(array_map(fn ($o) => mb_substr(trim((string) $o), 0, 100), array_filter((array) ($p['options'] ?? []), 'is_scalar')))) : null;
                if ($kind === 'select' && ! $options) {
                    throw new InvalidArgumentException("Campo \"{$label}\" do tipo lista sem opções.");
                }

                return [['label' => $label, 'key' => self::slugKey($label), 'type' => $kind, 'options' => $options, 'required' => ($p['required'] ?? false) === true], "Criar o campo de contato \"{$label}\""];
            })(),
            'create_contact' => (function () use ($s, $need, $p) {
                $name = $need($s('name', 200), 'nome');
                $tags = array_values(array_unique(array_filter(array_map(fn ($t) => mb_strtolower(mb_substr(trim((string) $t), 0, 50)), array_filter((array) ($p['tags'] ?? []), 'is_scalar')))));

                return [['name' => $name, 'phone' => self::digits($s('phone', 40)), 'email' => self::email($s('email', 200)), 'tags' => $tags], "Cadastrar o contato \"{$name}\""];
            })(),
            'create_product' => (function () use ($s, $need, $p) {
                $name = $need($s('name', 200), 'nome');
                $price = isset($p['unit_price']) && is_numeric($p['unit_price']) ? round(max(0, (float) $p['unit_price']), 2) : 0.0;

                return [['name' => $name, 'unit_price' => $price, 'description' => $s('description', 2000) ?: null, 'category' => $s('category', 100) ?: null,
                    'product_type' => $s('product_type') === 'service' ? 'service' : 'product'], "Cadastrar o produto \"{$name}\" (R$ ".number_format($price, 2, ',', '.').')'];
            })(),
            'create_task' => (function () use ($s, $need) {
                $title = $need($s('title', 200), 'título');
                $due = null;
                if ($s('due_at') !== '') {
                    try {
                        $due = Carbon::parse($s('due_at'), config('app.business_timezone', 'America/Sao_Paulo'))->utc()->format('Y-m-d H:i:s');
                    } catch (Throwable) {
                        $due = null;
                    }
                }

                return [['title' => $title, 'description' => $s('description', 2000) ?: null, 'due_at' => $due, 'priority' => in_array($s('priority'), self::PRIORITIES, true) ? $s('priority') : 'medium'],
                    "Criar a tarefa \"{$title}\""];
            })(),
        };

        return ['type' => $type, 'params' => $params, 'summary' => $summary];
    }

    /** @return array{status: string, message?: string} */
    private function execute(string $tenantId, Viewer $viewer, string $type, array $p): array
    {
        $db = Store::as($viewer);
        $exists = fn (string $table, string $column, string $value) => DB::table($table)->where('tenant_id', $tenantId)->whereRaw("LOWER({$column}) = ?", [mb_strtolower($value)])->exists();
        $done = ['status' => 'done'];
        $skip = fn (string $why) => ['status' => 'skipped', 'message' => $why];

        switch ($type) {
            case 'create_queue':
                if ($exists('queues', 'name', $p['name'])) {
                    return $skip('Essa fila já existe.');
                }
                $db->insert('queues', array_filter(['tenant_id' => $tenantId, 'name' => $p['name'], 'description' => $p['description'], 'color' => $p['color'], 'sla_minutes' => $p['sla_minutes'], 'is_active' => true], fn ($v) => $v !== null));

                return $done;
            case 'create_crm_column':
                if ($exists('crm_columns', 'name', $p['name'])) {
                    return $skip('Essa etapa já existe no CRM.');
                }
                $position = (int) DB::table('crm_columns')->where('pipeline_id', CrmRules::defaultPipeline($tenantId))->max('position') + 1;
                $db->insert('crm_columns', array_filter(['tenant_id' => $tenantId, 'name' => $p['name'], 'color' => $p['color'], 'position' => $position], fn ($v) => $v !== null));

                return $done;
            case 'create_crm_lead':
                $columns = DB::table('crm_columns')->where('pipeline_id', CrmRules::defaultPipeline($tenantId))->orderBy('position')->get(['id', 'name']);
                if ($columns->isEmpty()) {
                    throw new InvalidArgumentException('O CRM ainda não tem etapas: crie as etapas antes dos negócios.');
                }
                $column = $p['column'] ? $columns->first(fn ($c) => mb_strtolower($c->name) === mb_strtolower($p['column'])) : null;
                $column ??= $columns->first();
                $contactId = $p['phone'] ? DB::table('contacts')->where('tenant_id', $tenantId)->where('phone', $p['phone'])->value('id') : null;
                $db->insert('crm_leads', array_filter(['tenant_id' => $tenantId, 'column_id' => $column->id, 'contact_id' => $contactId, 'name' => $p['name'], 'phone' => $p['phone'],
                    'email' => $p['email'], 'value' => $p['value'], 'notes' => $p['notes'], 'position' => (int) DB::table('crm_leads')->where('column_id', $column->id)->max('position') + 1], fn ($v) => $v !== null));

                return $done + ['message' => "Na etapa \"{$column->name}\"."];
            case 'create_quick_reply':
                if ($exists('quick_replies', 'shortcut', $p['shortcut'])) {
                    return $skip('Esse atalho já existe.');
                }
                $db->insert('quick_replies', ['tenant_id' => $tenantId, 'shortcut' => $p['shortcut'], 'message' => $p['message']]);

                return $done;
            case 'create_knowledge':
                $dupe = $p['type'] === 'faq' ? $exists('ai_knowledge_base', 'question', $p['question']) : $exists('ai_knowledge_base', 'title', $p['title']);
                if ($dupe) {
                    return $skip('Já está na base de conhecimento.');
                }
                $db->insert('ai_knowledge_base', array_filter($p + ['tenant_id' => $tenantId, 'is_active' => true, 'priority' => 0], fn ($v) => $v !== null));

                return $done;
            case 'create_intent':
                if ($exists('chatbot_intents', 'name', $p['name'])) {
                    return $skip('Essa intenção já existe.');
                }
                $db->insert('chatbot_intents', array_filter($p + ['tenant_id' => $tenantId, 'is_active' => true], fn ($v) => $v !== null));

                return $done;
            case 'update_chatbot':
                $row = $db->first('chatbot_settings', ['tenant_id' => $tenantId]);
                $row ? $db->update('chatbot_settings', $row['id'], $p) : $db->insert('chatbot_settings', $p + ['tenant_id' => $tenantId]);

                return $done;
            case 'create_ai_agent':
                if ($exists('ai_agents', 'name', $p['name'])) {
                    return $skip('Já existe um agente com esse nome.');
                }
                $queue = $p['handoff_queue'] ? DB::table('queues')->where('tenant_id', $tenantId)->whereRaw('LOWER(name) = ?', [mb_strtolower($p['handoff_queue'])])->value('id') : null;
                AiAgents::save($tenantId, null, ['name' => $p['name'], 'instructions' => $p['instructions'], 'handoff_queue_id' => $queue,
                    'max_replies' => $p['max_replies'], 'temperature' => $p['temperature'], 'is_active' => false, 'use_knowledge' => true]);

                return $done + ['message' => $p['handoff_queue'] && ! $queue ? "A fila \"{$p['handoff_queue']}\" não existe: o agente ficou sem fila de passagem." : 'Ligue o agente em Agentes de IA depois de testar.'];
            case 'create_contact_field':
                if (DB::table('contact_fields')->where('tenant_id', $tenantId)->where('key', $p['key'])->exists()) {
                    return $skip('Esse campo já existe.');
                }
                $db->insert('contact_fields', array_filter($p + ['tenant_id' => $tenantId, 'position' => DB::table('contact_fields')->where('tenant_id', $tenantId)->count()], fn ($v) => $v !== null));

                return $done;
            case 'create_contact':
                if ($p['phone'] && DB::table('contacts')->where('tenant_id', $tenantId)->where('phone', $p['phone'])->exists()) {
                    return $skip('Já existe um contato com esse telefone.');
                }
                $db->insert('contacts', array_filter(['tenant_id' => $tenantId, 'name' => $p['name'], 'phone' => $p['phone'], 'email' => $p['email'], 'tags' => $p['tags'] ?: null], fn ($v) => $v !== null));

                return $done;
            case 'create_product':
                if ($exists('products', 'name', $p['name'])) {
                    return $skip('Já existe um produto com esse nome.');
                }
                $db->insert('products', array_filter($p + ['tenant_id' => $tenantId, 'is_active' => true], fn ($v) => $v !== null));

                return $done;
            case 'create_task':
                $db->insert('tasks', array_filter($p + ['tenant_id' => $tenantId, 'status' => 'pending', 'created_by' => $viewer->id, 'assigned_to' => $viewer->id], fn ($v) => $v !== null));

                return $done;
        }

        throw new InvalidArgumentException("Ação desconhecida: {$type}.");
    }

    /** Consulta feita na hora, só leitura. */
    private function lookup(string $tenantId, Viewer $viewer, string $type, array $p): array
    {
        $q = mb_substr(trim((string) (is_scalar($p['query'] ?? null) ? $p['query'] : '')), 0, 100);
        if (mb_strlen($q) < 2) {
            throw new InvalidArgumentException('Busca sem termo.');
        }
        $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $q).'%';
        $digits = self::digits($q);
        $table = $type === 'find_contact' ? 'contacts' : 'crm_leads';
        $query = DB::table($table)->where('tenant_id', $tenantId)->where(function ($w) use ($like, $digits) {
            $w->where('name', 'like', $like)->orWhere('email', 'like', $like);
            if ($digits && strlen($digits) >= 4) {
                $w->orWhere('phone', 'like', '%'.$digits.'%');
            }
        })->limit(10);
        if ($type === 'find_contact') {
            $rows = $query->whereNull('anonymized_at')->get(['id', 'name', 'phone', 'email', 'tags'])->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'phone' => $r->phone, 'email' => $r->email]);
        } else {
            $cols = DB::table('crm_columns')->where('tenant_id', $tenantId)->pluck('name', 'id');
            $rows = $query->get(['id', 'name', 'phone', 'email', 'value', 'column_id'])->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'phone' => $r->phone, 'email' => $r->email,
                'value' => $r->value !== null ? (float) $r->value : null, 'stage' => $cols[$r->column_id] ?? null]);
        }

        return ['type' => $type, 'query' => $q, 'results' => $rows->values()->all()];
    }

    private function systemPrompt(string $tenantId): string
    {
        $catalog = collect(self::ACTIONS + self::LOOKUPS)->map(fn ($d, $type) => "- {$type}: {$d[0]}. params: {$d[1]}")->implode("\n");

        return 'Você é o assistente de configuração do OmniFlow, um sistema de atendimento por WhatsApp e outros canais com CRM, chatbot, agentes de IA, produtos e tarefas. '
            ."Você conversa com o ADMINISTRADOR de uma empresa (não com clientes dela) e monta a configuração que ele pedir, em português do Brasil.\n\n"
            ."Regras:\n"
            ."- Proponha só ações da lista abaixo. Para algo fora da lista, explique em reply onde o administrador faz isso no sistema.\n"
            ."- Nada é aplicado agora: o administrador confere o plano e clica em Aplicar. Não diga que já criou.\n"
            ."- Não repita o que já existe (veja a configuração atual). Não invente preços, telefones, e-mails nem dados da empresa: use só o que o administrador informou; quando faltar algo importante, pergunte em reply e não proponha a ação.\n"
            .'- Textos para clientes devem ser curtos, educados e no tom da empresa. Use no máximo '.self::MAX_ACTIONS." ações por resposta.\n"
            ."- Para dúvidas sobre o sistema, responda em reply sem ações.\n\n"
            ."Ações disponíveis:\n{$catalog}\n\n"
            ."Configuração atual da empresa:\n".$this->snapshot($tenantId)."\n\n"
            .'Responda SEMPRE só com JSON: {"reply": "texto curto para o administrador", "actions": [{"type": "...", "params": {...}}]}';
    }

    /** Resumo da configuração atual, para a IA não repetir o que já existe. */
    private function snapshot(string $tenantId): string
    {
        $names = fn (string $table, string $col, int $limit = 60) => DB::table($table)->where('tenant_id', $tenantId)->limit($limit)->pluck($col)->filter()->map(fn ($v) => mb_substr((string) $v, 0, 80))->implode(', ') ?: '(nenhum)';
        $tenant = DB::table('tenants')->where('id', $tenantId)->first(['name']);
        $bot = DB::table('chatbot_settings')->where('tenant_id', $tenantId)->first();
        $lines = [
            'Empresa: '.($tenant->name ?? ''),
            'Canais: '.(DB::table('channels')->where('tenant_id', $tenantId)->get(['name', 'type', 'status'])->map(fn ($c) => "{$c->name} ({$c->type}, {$c->status})")->implode(', ') ?: '(nenhum: conecte em Canais)'),
            'Filas: '.$names('queues', 'name'),
            'Etapas do CRM (em ordem): '.(DB::table('crm_columns')->where('pipeline_id', DB::table('crm_pipelines')->where('tenant_id', $tenantId)->whereNull('deleted_at')->orderBy('position')->value('id'))->orderBy('position')->pluck('name')->implode(' > ') ?: '(nenhuma)'),
            'Agentes de IA: '.$names('ai_agents', 'name'),
            'Respostas rápidas: '.$names('quick_replies', 'shortcut'),
            'Intenções do chatbot: '.$names('chatbot_intents', 'name'),
            'Campos de contato: '.$names('contact_fields', 'label'),
            'Base de conhecimento: '.DB::table('ai_knowledge_base')->where('tenant_id', $tenantId)->count().' itens ('.(DB::table('ai_knowledge_base')->where('tenant_id', $tenantId)->limit(40)->get(['question', 'title'])->map(fn ($k) => mb_substr((string) ($k->question ?: $k->title), 0, 60))->filter()->implode('; ') ?: 'vazia').')',
            'Produtos: '.DB::table('products')->where('tenant_id', $tenantId)->count().' ('.$names('products', 'name', 30).')',
            'Chatbot: '.($bot ? (($bot->is_active ? 'ligado' : 'desligado').'; boas-vindas: '.($bot->welcome_message ? 'definida' : 'não definida').'; transferência: '.($bot->transfer_message ? 'definida' : 'não definida')) : 'não configurado'),
        ];

        return implode("\n", $lines);
    }

    public static function parseJson(string $text): ?array
    {
        $text = preg_replace('/^```(?:json)?\s*|\s*```$/m', '', trim($text));
        if (! preg_match('/\{.*\}/s', (string) $text, $m)) {
            return null;
        }
        $data = json_decode($m[0], true);

        return is_array($data) ? $data : null;
    }

    private static function digits(string $v): ?string
    {
        $d = preg_replace('/\D+/', '', $v);

        return $d !== '' ? $d : null;
    }

    private static function email(string $v): ?string
    {
        return filter_var($v, FILTER_VALIDATE_EMAIL) ? mb_strtolower($v) : null;
    }

    /** Mesmo formato da tela de campos (src/components/contacts/customFields.tsx). */
    public static function slugKey(string $s): string
    {
        return mb_substr(trim(preg_replace('/[^a-z0-9]+/', '_', strtolower(Str::ascii($s))), '_'), 0, 60);
    }
}
