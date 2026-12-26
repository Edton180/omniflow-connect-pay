<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\MenuRouter;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

/**
 * Agentes de IA do chatbot (Chatbot › Agentes de IA): conversam com o cliente usando o histórico
 * do atendimento e a base de conhecimento da empresa, e passam para um atendente quando o
 * cliente pede, quando não sabem responder ou depois do limite de respostas.
 */
class AiAgents
{
    public const DEFAULT_KEYWORDS = 'atendente, humano, pessoa, falar com alguem, falar com alguém, suporte humano';

    private const HISTORY = 20;

    public const TONES = ['friendly' => 'simpático e próximo', 'formal' => 'formal e cordial', 'neutral' => 'direto e objetivo'];

    public const REASONS = ['customer_request' => 'Cliente pediu um atendente', 'reply_limit' => 'Chegou ao limite de respostas',
        'ai_error' => 'A IA não respondeu', 'ai_decided' => 'A IA passou para um atendente', 'ai_transfer' => 'Transferiu para a fila'];

    public const LENGTHS = ['short' => 'curtas (até duas frases)', 'medium' => 'médias (um parágrafo)', 'long' => 'completas quando o assunto pedir'];

    public function __construct(private readonly AiProviders $ai, private readonly AiAssistant $assistant) {}

    public static function list(string $tenantId): array
    {
        return DB::table('ai_agents')->where('tenant_id', $tenantId)->orderBy('name')->get()->map(fn ($r) => self::row($r))->all();
    }

    public static function find(string $id): ?array
    {
        $r = DB::table('ai_agents')->where('id', $id)->first();

        return $r ? self::row($r) : null;
    }

    private static function row(object $r): array
    {
        $a = (array) $r;
        $a['channel_ids'] = json_decode((string) ($a['channel_ids'] ?? '[]'), true) ?: [];
        $a['is_active'] = (bool) $a['is_active'];
        $a['use_knowledge'] = (bool) $a['use_knowledge'];
        $a['temperature'] = (float) $a['temperature'];
        $a['max_replies'] = (int) $a['max_replies'];
        $a['team_ids'] = json_decode((string) ($a['team_ids'] ?? '[]'), true) ?: [];
        $a['skills'] = json_decode((string) ($a['skills'] ?? '[]'), true) ?: [];
        $a['split_messages'] = (bool) ($a['split_messages'] ?? false);
        $a['silent'] = (bool) ($a['silent'] ?? false);
        $a['follow_up'] = json_decode((string) ($a['follow_up'] ?? ''), true) ?: null;
        $a['knowledge_categories'] = json_decode((string) ($a['knowledge_categories'] ?? '[]'), true) ?: [];
        $a['role'] ??= 'agent';
        $a['tone'] ??= 'friendly';
        $a['reply_length'] ??= 'short';

        return $a;
    }

    public static function save(string $tenantId, ?string $id, array $data): array
    {
        $name = trim((string) ($data['name'] ?? ''));
        if ($name === '') {
            throw new InvalidArgumentException('Dê um nome ao agente.');
        }
        $channels = array_values(array_filter(array_map('strval', (array) ($data['channel_ids'] ?? []))));
        foreach ($channels as $c) {
            if (! DB::table('channels')->where('id', $c)->where('tenant_id', $tenantId)->exists()) {
                throw new InvalidArgumentException('Canal inválido para esta empresa.');
            }
        }
        $queue = ($data['handoff_queue_id'] ?? null) ?: null;
        if ($queue && ! DB::table('queues')->where('id', $queue)->where('tenant_id', $tenantId)->exists()) {
            throw new InvalidArgumentException('Fila inválida para esta empresa.');
        }
        $role = in_array($data['role'] ?? 'agent', ['agent', 'supervisor'], true) ? ($data['role'] ?? 'agent') : 'agent';
        $team = array_values(array_filter(array_map('strval', (array) ($data['team_ids'] ?? [])),
            fn ($t) => $t !== $id && DB::table('ai_agents')->where('id', $t)->where('tenant_id', $tenantId)->where('role', 'agent')->exists()));
        if ($role === 'supervisor' && ! $team) {
            throw new InvalidArgumentException('Escolha os agentes da equipe do supervisor.');
        }
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $values = [
            'description' => mb_substr(trim((string) ($data['description'] ?? '')), 0, 1000) ?: null,
            'role' => $role,
            'team_ids' => json_encode($role === 'supervisor' ? $team : []),
            'skills' => json_encode($role === 'supervisor' ? [] : AgentSkills::clean($tenantId, $data['skills'] ?? [])),
            'tone' => in_array($data['tone'] ?? '', array_keys(self::TONES), true) ? $data['tone'] : 'friendly',
            'reply_length' => in_array($data['reply_length'] ?? '', array_keys(self::LENGTHS), true) ? $data['reply_length'] : 'short',
            'split_messages' => (bool) ($data['split_messages'] ?? false),
            'silent' => (bool) ($data['silent'] ?? false),
            'knowledge_categories' => json_encode(array_values(array_unique(array_filter(array_map(fn ($c) => mb_substr(trim((string) $c), 0, 100), (array) ($data['knowledge_categories'] ?? [])))))),
            'follow_up' => ($f = self::followUp(['follow_up' => $data['follow_up'] ?? null])) ? json_encode($f, JSON_UNESCAPED_UNICODE) : null,
            'name' => mb_substr($name, 0, 120),
            'instructions' => trim((string) ($data['instructions'] ?? '')) ?: null,
            'model' => trim((string) ($data['model'] ?? '')) ?: null,
            'channel_ids' => json_encode($channels),
            'handoff_queue_id' => $queue,
            'handoff_message' => trim((string) ($data['handoff_message'] ?? '')) ?: null,
            'handoff_keywords' => trim((string) ($data['handoff_keywords'] ?? self::DEFAULT_KEYWORDS)),
            'max_replies' => max(1, min(100, (int) ($data['max_replies'] ?? 10))),
            'use_knowledge' => (bool) ($data['use_knowledge'] ?? true),
            'temperature' => max(0, min(1, (float) ($data['temperature'] ?? 0.4))),
            'is_active' => (bool) ($data['is_active'] ?? true),
            'updated_at' => $now,
        ];
        if ($id) {
            if (! DB::table('ai_agents')->where('id', $id)->where('tenant_id', $tenantId)->exists()) {
                throw new InvalidArgumentException('Agente não encontrado.');
            }
            DB::table('ai_agents')->where('id', $id)->update($values);
        } else {
            $id = Schema::newId();
            DB::table('ai_agents')->insert($values + ['id' => $id, 'tenant_id' => $tenantId, 'created_at' => $now]);
        }

        return self::find($id);
    }

    public static function delete(string $tenantId, string $id): void
    {
        DB::table('ai_agents')->where('id', $id)->where('tenant_id', $tenantId)->delete();
        DB::table('ticket_ai_sessions')->where('agent_id', $id)->update(['agent_id' => null]);
    }

    /**
     * Agente que atende este ticket: o que já conversa com o cliente, o escolhido numa opção do
     * menu (Encaminhar para o chatbot), o supervisor do canal ou o primeiro ativo do canal.
     */
    public static function pick(array $channel, array $ticket): ?array
    {
        $session = DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->first();
        if ($session && ! $session->is_ai_active) {
            return null;
        }
        $active = fn (?string $id) => $id ? (($a = self::find($id)) && $a['is_active'] && $a['tenant_id'] === $channel['tenant_id'] ? $a : null) : null;
        if ($session && ($a = $active($session->agent_id))) {
            return $a;
        }
        $meta = DB::table('conversation_metadata')->where('ticket_id', $ticket['id'])->orderByDesc('created_at')->first(['routed_to', 'routed_target_id']);
        if ($meta && in_array($meta->routed_to, ['forward_to_bot', 'assistant_gpt', 'assistant_gemini', 'assistant_grok'], true) && ($a = $active($meta->routed_target_id))) {
            return $a;
        }
        // o supervisor do canal tem a vez: ele escolhe o agente da equipe
        $agents = collect(self::list($channel['tenant_id']))->sortBy(fn ($a) => $a['role'] === 'supervisor' ? 0 : 1)->values();
        foreach ($agents as $a) {
            if ($a['is_active'] && (! $a['channel_ids'] || in_array($channel['id'], $a['channel_ids'], true))) {
                return $a;
            }
        }

        return null;
    }

    /**
     * Responde o cliente. Devolve true quando o agente cuidou da mensagem (respondeu, passou para um
     * atendente ou concluiu) e false quando é silencioso (só roda as habilidades e deixa o resto do
     * atendimento seguir).
     *
     * @param  callable(string): void  $reply
     */
    public function handle(array $agent, array $channel, array $ticket, array $contact, string $text, callable $reply): bool
    {
        $session = $this->session($ticket, $agent);
        // O cliente respondeu: o follow-up pendente perde a validade (o próximo é marcado depois da resposta)
        DB::table('ticket_ai_sessions')->where('id', $session->id)->update(['follow_up_at' => null, 'follow_ups' => 0]);
        if (self::wantsHuman($text, (string) ($agent['handoff_keywords'] ?? self::DEFAULT_KEYWORDS))) {
            $this->handoff($agent, $ticket, $reply, 'customer_request');

            return true;
        }
        if (($agent['role'] ?? 'agent') === 'supervisor') {
            try {
                $routed = $this->route($agent, $this->history($ticket['id']));
            } catch (RuntimeException) {
                $this->handoff($agent, $ticket, $reply, 'ai_error');

                return true;
            }
            if (! $routed['agent']) {
                $reply($routed['reply'] !== '' ? $routed['reply'] : 'Pode me contar um pouco mais sobre o que você precisa?');
                AgentLog::write($agent, $ticket, 'reply', $routed['reply']);

                return true;
            }
            AgentLog::write($agent, $ticket, 'route', "Passou para o agente {$routed['agent']['name']}", ['agent_id' => $routed['agent']['id']]);
            $agent = $routed['agent'];
            $session = $this->session($ticket, $agent);
        }
        if ((int) $session->ai_replies >= (int) $agent['max_replies']) {
            $this->handoff($agent, $ticket, $reply, 'reply_limit');

            return true;
        }

        try {
            $answer = $this->answer($agent, $channel['tenant_id'], $contact, $this->history($ticket['id']), $channel['type'] ?? null, $ticket);
        } catch (RuntimeException) {
            $this->handoff($agent, $ticket, $reply, 'ai_error');

            return true;
        }
        $silent = ! empty($agent['silent']);
        $done = AgentSkills::run($agent, $ticket, $contact, $answer['actions']);
        // Consultou API/MCP: a IA responde de novo com o resultado (uma vez só, sem novas consultas)
        if ($done['data'] && ! $done['closed'] && ! $done['agent'] && ! $done['transfer'] && ! $done['flow']) {
            try {
                $answer = $this->answer($agent, $channel['tenant_id'], $contact, $this->history($ticket['id']), $channel['type'] ?? null, $ticket,
                    "\n\nResultados das consultas que você pediu (use para responder; não peça de novo):\n".implode("\n", $done['data']));
            } catch (RuntimeException) {
                $this->handoff($agent, $ticket, $reply, 'ai_error');

                return true;
            }
            $again = AgentSkills::run($agent, $ticket, $contact, $answer['actions'], false);
            foreach (['transfer', 'closed', 'flow'] as $k) {
                $done[$k] = $done[$k] || $again[$k];
            }
            $done['agent'] ??= $again['agent'];
        }
        $say = function (string $text) use ($agent, $ticket, $reply, $silent) {
            if ($silent || $text === '') {
                return;
            }
            foreach (self::split($text, ! empty($agent['split_messages'])) as $part) {
                $reply($part);
            }
            AgentLog::write($agent, $ticket, 'reply', $text);
        };
        if ($silent) {
            return false;
        }
        if ($done['flow']) {
            return true;
        }
        if ($done['closed'] || $done['agent']) {
            $say($answer['reply']);

            return true;
        }
        if ($done['transfer']) {
            $say($answer['reply']);
            $this->handoff($agent, $ticket, $reply, 'ai_transfer', true);

            return true;
        }
        if ($answer['handoff'] || $answer['reply'] === '') {
            $say($answer['reply']);
            $this->handoff($agent, $ticket, $reply, 'ai_decided', $answer['reply'] !== '');

            return true;
        }
        $say($answer['reply']);
        $follow = self::followUp($agent);
        DB::table('ticket_ai_sessions')->where('id', $session->id)->update(['ai_replies' => (int) $session->ai_replies + 1, 'follow_ups' => 0,
            'follow_up_at' => $follow ? now()->utc()->addMinutes($follow['minutes'])->format('Y-m-d H:i:s.u') : null, 'updated_at' => now()->utc()]);

        return true;
    }

    /**
     * Follow-up do agente (retomar quando o cliente some), já conferido; null = desligado.
     *
     * @return array{minutes: int, attempts: int, final_message: string, close: bool}|null
     */
    public static function followUp(array $agent): ?array
    {
        $f = $agent['follow_up'] ?? null;
        $f = is_array($f) ? $f : (json_decode((string) $f, true) ?: null);
        if (! $f || empty($f['enabled'])) {
            return null;
        }

        return ['enabled' => true, 'minutes' => max(5, min(1440, (int) ($f['minutes'] ?? 30))), 'attempts' => max(1, min(5, (int) ($f['attempts'] ?? 1))),
            'final_message' => mb_substr(trim((string) ($f['final_message'] ?? '')), 0, 1000), 'close' => (bool) ($f['close'] ?? false)];
    }

    /**
     * Manda os follow-ups que chegaram na hora (comando ai:follow-ups, a cada minuto): a IA retoma a conversa;
     * depois da última tentativa vai a mensagem final e, se marcado, o atendimento é concluído.
     */
    public function runFollowUps(int $limit = 100): int
    {
        $sent = 0;
        $due = DB::table('ticket_ai_sessions')->where('is_ai_active', true)->whereNotNull('follow_up_at')
            ->where('follow_up_at', '<=', now()->utc()->format('Y-m-d H:i:s.u'))->orderBy('follow_up_at')->limit($limit)->get();
        foreach ($due as $session) {
            DB::table('ticket_ai_sessions')->where('id', $session->id)->update(['follow_up_at' => null]);
            $agent = $session->agent_id ? self::find($session->agent_id) : null;
            $ticket = Store::system()->find('tickets', $session->ticket_id);
            $follow = $agent ? self::followUp($agent) : null;
            $last = DB::table('messages')->where('ticket_id', $session->ticket_id)->where('is_private', false)->orderByDesc('created_at')->value('is_from_contact');
            if (! $follow || ! $agent['is_active'] || ! $ticket || in_array($ticket['status'], ['closed', 'resolved'], true) || ! empty($ticket['assigned_to']) || $last) {
                continue;
            }
            $channels = app(ChannelManager::class);
            if ((int) $session->follow_ups < $follow['attempts']) {
                $contact = $ticket['contact_id'] ? (Store::system()->find('contacts', $ticket['contact_id']) ?? []) : [];
                try {
                    $text = $this->answer(['skills' => []] + $agent, $ticket['tenant_id'], $contact, $this->history($ticket['id']), null, $ticket,
                        "\n\nO cliente parou de responder. Escreva UMA mensagem curta e gentil retomando a conversa de onde parou (tentativa "
                        .((int) $session->follow_ups + 1)." de {$follow['attempts']}). Não use ações nem handoff.")['reply'];
                } catch (RuntimeException) {
                    $text = '';
                }
                if ($text === '') {
                    // A IA falhou agora: tenta de novo em 5 minutos sem gastar a tentativa
                    DB::table('ticket_ai_sessions')->where('id', $session->id)->update(['follow_up_at' => now()->utc()->addMinutes(5)->format('Y-m-d H:i:s.u')]);

                    continue;
                }
                $channels->reply($ticket, $text);
                AgentLog::write($agent, $ticket, 'follow_up', $text);
                DB::table('ticket_ai_sessions')->where('id', $session->id)->update(['follow_ups' => (int) $session->follow_ups + 1,
                    'follow_up_at' => now()->utc()->addMinutes($follow['minutes'])->format('Y-m-d H:i:s.u'), 'updated_at' => now()->utc()]);
            } else {
                if ($follow['final_message'] !== '') {
                    $channels->reply($ticket, $follow['final_message']);
                }
                if ($follow['close']) {
                    Store::system()->update('tickets', $ticket['id'], ['status' => 'closed', 'close_reason' => 'Sem resposta do cliente', 'closed_at' => now()->utc()]);
                }
                AgentLog::write($agent, $ticket, 'follow_up', $follow['close'] ? 'Mensagem final e atendimento concluído' : 'Mensagem final enviada');
            }
            $sent++;
        }

        return $sent;
    }

    /** Quebra um texto longo em mensagens (uma por parágrafo, no máximo 5). */
    public static function split(string $text, bool $split): array
    {
        $parts = $split ? array_values(array_filter(array_map('trim', preg_split('/\n\s*\n/', $text)))) : [];
        if (count($parts) > 5) {
            $parts = [...array_slice($parts, 0, 4), implode("\n\n", array_slice($parts, 4))];
        }

        return $parts ?: [$text];
    }

    /**
     * Supervisor: entende o que o cliente quer e escolhe o agente da equipe. Sem certeza, faz uma pergunta.
     *
     * @return array{agent: ?array, reply: string}
     */
    public function route(array $supervisor, array $history): array
    {
        $team = array_values(array_filter(array_map(fn ($id) => self::find((string) $id), $supervisor['team_ids'] ?? []),
            fn ($a) => $a && $a['is_active'] && $a['tenant_id'] === $supervisor['tenant_id'] && $a['role'] === 'agent'));
        if (! $team) {
            throw new RuntimeException('Supervisor sem equipe ativa.');
        }
        $list = collect($team)->map(fn ($a) => "- \"{$a['id']}\": {$a['name']}. ".trim((string) ($a['description'] ?: mb_substr((string) $a['instructions'], 0, 300))))->implode("\n");
        $settings = $this->assistant->settings($supervisor['tenant_id']);
        $system = trim((string) $supervisor['instructions'])."\n\nVocê é o supervisor do atendimento por chat desta empresa. Leia a conversa, entenda o que o cliente quer e escolha o agente da equipe que deve atender:\n"
            .$list."\n\nResponda SEMPRE só com JSON: {\"agent_id\": \"id\", \"reply\": \"\"}. Se ainda não der para saber o assunto, use \"agent_id\": null e faça em \"reply\" uma pergunta curta e educada ao cliente, em português do Brasil.";
        $conversation = collect($history)->map(fn ($m) => ($m['role'] === 'cliente' ? 'Cliente' : 'Atendimento').': '.$m['text'])->implode("\n");
        $chain = $this->ai->chain($supervisor['tenant_id'], $supervisor['model'] ?: (($settings['default_model'] ?? null) ?: null), ($settings['ai_provider'] ?? null) ?: null);
        $res = $this->ai->withFallback($chain, $system, "Conversa:\n{$conversation}", 300, 0.1);
        $parsed = preg_match('/\{.*\}/s', (string) $res['text'], $m) ? json_decode($m[0], true) : null;
        $chosen = collect($team)->firstWhere('id', is_array($parsed) ? (string) ($parsed['agent_id'] ?? '') : '');

        return ['agent' => $chosen, 'reply' => trim((string) (is_array($parsed) ? ($parsed['reply'] ?? '') : ''))];
    }

    /**
     * Pede a resposta à IA. $history é a conversa em ordem ([role => cliente|agente, text]).
     *
     * @return array{reply: string, handoff: bool, actions: list<array>, provider: ?string, model: ?string}
     */
    public function answer(array $agent, string $tenantId, array $contact, array $history, ?string $channelType = null, array $ticket = [], string $extra = ''): array
    {
        $settings = $this->assistant->settings($tenantId);
        $query = collect($history)->where('role', 'cliente')->take(-3)->pluck('text')->implode(' ');
        $kb = ! empty($agent['use_knowledge']) ? $this->assistant->knowledge($tenantId, 40, $query, $agent['knowledge_categories'] ?? []) : '';
        $first = trim(explode(' ', trim((string) ($contact['name'] ?? '')))[0] ?? '');
        $tone = self::TONES[$agent['tone'] ?? 'friendly'] ?? self::TONES['friendly'];
        $length = self::LENGTHS[$agent['reply_length'] ?? 'short'] ?? self::LENGTHS['short'];
        $skills = AgentSkills::prompt($agent, $ticket, $contact);
        $system = trim((string) ($agent['instructions'] ?: ($settings['personality_prompt'] ?? '')))."\n\n"
            ."Você é {$agent['name']}, assistente virtual de atendimento desta empresa, falando com o cliente pelo chat"
            .($channelType ? " ({$channelType})" : '').". Responda em português do Brasil, num tom {$tone}, com respostas {$length}, como numa conversa de WhatsApp.\n"
            .($first !== '' ? "O nome do cliente é {$first}.\n" : '')
            ."Use só as informações da empresa abaixo e do histórico. Não invente preços, prazos, políticas nem dados. Se não souber, se o assunto exigir uma pessoa (reclamação séria, negociação, dados sensíveis) ou se o cliente pedir um atendente, passe para um atendente.\n"
            .$kb.$skills.$extra
            ."\n\nResponda SEMPRE só com JSON: {\"reply\": \"texto para o cliente\", \"handoff\": false".($skills !== '' ? ', "actions": []' : '').'}. Use "handoff": true para passar para um atendente (o reply pode avisar o cliente).';
        $conversation = collect($history)->map(fn ($m) => ($m['role'] === 'cliente' ? 'Cliente' : 'Você').': '.$m['text'])->implode("\n");
        $model = $agent['model'] ?: (($settings['default_model'] ?? null) ?: null);
        $chain = $this->ai->chain($tenantId, $model, ($settings['ai_provider'] ?? null) ?: null);
        $tokens = ['short' => 600, 'medium' => 900, 'long' => 1500][$agent['reply_length'] ?? 'short'] ?? 600;
        $res = $this->ai->withFallback($chain, $system, "Conversa até agora:\n{$conversation}\n\nResponda à última mensagem do cliente.",
            $tokens, (float) ($agent['temperature'] ?? 0.4));

        $text = trim($res['text']);
        $parsed = preg_match('/\{.*\}/s', $text, $m) ? json_decode($m[0], true) : null;
        if (is_array($parsed) && array_key_exists('reply', $parsed)) {
            $actions = array_values(array_filter((array) ($parsed['actions'] ?? []), 'is_array'));

            return ['reply' => trim((string) $parsed['reply']), 'handoff' => (bool) ($parsed['handoff'] ?? false), 'actions' => $actions, 'provider' => $res['provider'], 'model' => $res['model']];
        }

        return ['reply' => $text, 'handoff' => false, 'actions' => [], 'provider' => $res['provider'], 'model' => $res['model']];
    }

    public static function wantsHuman(string $text, string $keywords): bool
    {
        $t = ' '.MenuRouter::normalize($text).' ';
        foreach (array_filter(array_map('trim', explode(',', $keywords))) as $k) {
            $k = MenuRouter::normalize($k);
            if ($k !== '' && str_contains($t, ' '.$k.' ')) {
                return true;
            }
        }

        return false;
    }

    /** @return list<array{role: string, text: string}> */
    private function history(string $ticketId): array
    {
        return DB::table('messages')->where('ticket_id', $ticketId)->whereNotNull('content')->where('content', '!=', '')
            ->orderByDesc('created_at')->limit(self::HISTORY)->get(['content', 'is_from_contact'])
            ->reverse()->map(fn ($m) => ['role' => $m->is_from_contact ? 'cliente' : 'agente', 'text' => mb_substr((string) $m->content, 0, 1500)])
            ->values()->all();
    }

    private function session(array $ticket, array $agent): object
    {
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $row = DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->first();
        if (! $row) {
            DB::table('ticket_ai_sessions')->insert(['id' => Schema::newId(), 'ticket_id' => $ticket['id'], 'tenant_id' => $ticket['tenant_id'],
                'is_ai_active' => true, 'agent_id' => $agent['id'], 'ai_replies' => 0, 'created_at' => $now, 'updated_at' => $now]);
        } elseif ($row->agent_id !== $agent['id']) {
            DB::table('ticket_ai_sessions')->where('id', $row->id)->update(['agent_id' => $agent['id'], 'ai_replies' => 0, 'updated_at' => $now]);
        }

        return DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->first();
    }

    /** Passa para um atendente: avisa o cliente, põe na fila do agente e desliga a IA neste ticket. */
    private function handoff(array $agent, array $ticket, callable $reply, string $reason, bool $alreadyWarned = false): void
    {
        if (! $alreadyWarned) {
            $settings = $this->assistant->settings($ticket['tenant_id']);
            $reply((string) ($agent['handoff_message'] ?: ($settings['transfer_message'] ?? null) ?: 'Vou chamar um atendente para continuar com você. Um momento, por favor.'));
        }
        AgentLog::write($agent, $ticket, 'handoff', self::REASONS[$reason] ?? $reason);
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->update(['is_ai_active' => false, 'reason' => $reason, 'updated_at' => $now]);
        // Lê a fila de novo: a habilidade "transferir" pode ter acabado de escolher uma
        if (! empty($agent['handoff_queue_id']) && empty(DB::table('tickets')->where('id', $ticket['id'])->value('queue_id'))) {
            Store::system()->update('tickets', $ticket['id'], ['queue_id' => $agent['handoff_queue_id']]);
        }
        $db = Store::system();
        $meta = $db->first('conversation_metadata', ['ticket_id' => $ticket['id']], ['created_at' => 'desc']);
        $values = ['conversation_state' => 'waiting_agent', 'routed_to' => 'ai_handoff'];
        $meta ? $db->update('conversation_metadata', $meta['id'], $values) : $db->insert('conversation_metadata', $values + ['ticket_id' => $ticket['id'], 'channel_id' => $ticket['channel_id'], 'contact_id' => $ticket['contact_id']]);
    }
}
