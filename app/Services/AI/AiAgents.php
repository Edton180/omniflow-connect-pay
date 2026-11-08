<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Schema;
use App\Data\Store;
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
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $values = [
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
     * menu (Encaminhar para o chatbot) ou o primeiro ativo do canal.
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
        foreach (self::list($channel['tenant_id']) as $a) {
            if ($a['is_active'] && (! $a['channel_ids'] || in_array($channel['id'], $a['channel_ids'], true))) {
                return $a;
            }
        }

        return null;
    }

    /**
     * Responde o cliente. Devolve true quando o agente cuidou da mensagem (respondeu ou passou
     * para um atendente).
     *
     * @param  callable(string): void  $reply
     */
    public function handle(array $agent, array $channel, array $ticket, array $contact, string $text, callable $reply): bool
    {
        $session = $this->session($ticket, $agent);
        if (self::wantsHuman($text, (string) ($agent['handoff_keywords'] ?? self::DEFAULT_KEYWORDS))) {
            $this->handoff($agent, $ticket, $reply, 'customer_request');

            return true;
        }
        if ((int) $session->ai_replies >= (int) $agent['max_replies']) {
            $this->handoff($agent, $ticket, $reply, 'reply_limit');

            return true;
        }

        try {
            $answer = $this->answer($agent, $channel['tenant_id'], $contact, $this->history($ticket['id']), $channel['type'] ?? null);
        } catch (RuntimeException) {
            $this->handoff($agent, $ticket, $reply, 'ai_error');

            return true;
        }
        if ($answer['handoff'] || $answer['reply'] === '') {
            if ($answer['reply'] !== '') {
                $reply($answer['reply']);
            }
            $this->handoff($agent, $ticket, $reply, 'ai_decided', $answer['reply'] !== '');

            return true;
        }
        $reply($answer['reply']);
        DB::table('ticket_ai_sessions')->where('id', $session->id)->update(['ai_replies' => (int) $session->ai_replies + 1, 'updated_at' => now()->utc()]);

        return true;
    }

    /**
     * Pede a resposta à IA. $history é a conversa em ordem ([role => cliente|agente, text]).
     *
     * @return array{reply: string, handoff: bool, provider: ?string, model: ?string}
     */
    public function answer(array $agent, string $tenantId, array $contact, array $history, ?string $channelType = null): array
    {
        $global = AiProviders::globalConfig();
        $settings = $this->assistant->settings($tenantId);
        $kb = ! empty($agent['use_knowledge']) ? $this->assistant->knowledge($tenantId, 40) : '';
        $first = trim(explode(' ', trim((string) ($contact['name'] ?? '')))[0] ?? '');
        $system = trim(($global['globalPersonality'] ?? '')."\n".($agent['instructions'] ?: ($settings['personality_prompt'] ?? '')))."\n\n"
            ."Você é {$agent['name']}, assistente virtual de atendimento desta empresa, falando com o cliente pelo chat"
            .($channelType ? " ({$channelType})" : '').". Responda em português do Brasil, curto, claro e educado, como numa conversa de WhatsApp.\n"
            .($first !== '' ? "O nome do cliente é {$first}.\n" : '')
            ."Use só as informações da empresa abaixo e do histórico. Não invente preços, prazos, políticas nem dados. Se não souber, se o assunto exigir uma pessoa (reclamação séria, negociação, dados sensíveis) ou se o cliente pedir um atendente, passe para um atendente.\n"
            .$kb
            ."\n\nResponda SEMPRE só com JSON: {\"reply\": \"texto para o cliente\", \"handoff\": false}. Use \"handoff\": true para passar para um atendente (o reply pode avisar o cliente).";
        $conversation = collect($history)->map(fn ($m) => ($m['role'] === 'cliente' ? 'Cliente' : 'Você').': '.$m['text'])->implode("\n");
        $model = $agent['model'] ?: (($channelType ? ($global['channelModelMapping'][$channelType] ?? null) : null) ?: ($settings['default_model'] ?? null) ?: ($global['defaultModel'] ?? null));
        $fallback = ($global['fallbackEnabled'] ?? true) === false ? null : ($global['fallbackModel'] ?? null);
        $chain = $this->ai->chain($tenantId, $model, ($settings['ai_provider'] ?? null) ?: null, $fallback);
        $res = $this->ai->withFallback($chain, $system, "Conversa até agora:\n{$conversation}\n\nResponda à última mensagem do cliente.",
            (int) ($global['maxTokens'] ?? 600), (float) ($agent['temperature'] ?? 0.4));

        $text = trim($res['text']);
        $parsed = preg_match('/\{.*\}/s', $text, $m) ? json_decode($m[0], true) : null;
        if (is_array($parsed) && array_key_exists('reply', $parsed)) {
            return ['reply' => trim((string) $parsed['reply']), 'handoff' => (bool) ($parsed['handoff'] ?? false), 'provider' => $res['provider'], 'model' => $res['model']];
        }

        return ['reply' => $text, 'handoff' => false, 'provider' => $res['provider'], 'model' => $res['model']];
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
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->update(['is_ai_active' => false, 'reason' => $reason, 'updated_at' => $now]);
        if (! empty($agent['handoff_queue_id']) && empty($ticket['queue_id'])) {
            Store::system()->update('tickets', $ticket['id'], ['queue_id' => $agent['handoff_queue_id']]);
        }
        $db = Store::system();
        $meta = $db->first('conversation_metadata', ['ticket_id' => $ticket['id']], ['created_at' => 'desc']);
        $values = ['conversation_state' => 'waiting_agent', 'routed_to' => 'ai_handoff'];
        $meta ? $db->update('conversation_metadata', $meta['id'], $values) : $db->insert('conversation_metadata', $values + ['ticket_id' => $ticket['id']]);
    }
}
