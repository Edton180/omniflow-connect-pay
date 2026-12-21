<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Menu automático do canal (tela Canais › Menu): mostra as opções para o contato,
 * entende a resposta ("1", "Financeiro"...) e executa a ação da opção (fila,
 * submenu, mensagem, arquivo, encerrar, etc.).
 */
class MenuRouter
{
    private const ACTION_ALIASES = [
        'queue' => 'forward_to_queue',
        'assistant' => 'assistant_gpt',
        'message' => 'send_message',
        'file' => 'send_file',
        'webhook' => 'call_webhook',
        'flow' => 'send_flow',
    ];

    private Store $db;

    public function __construct()
    {
        $this->db = Store::system();
    }

    /**
     * @param  callable(string): void  $reply  envia uma mensagem ao contato
     * @return bool true quando o menu tratou a mensagem
     */
    /** Estados em que o menu continua respondendo às mensagens do cliente. */
    private const MENU_STATES = ['in_menu', null, ''];

    /** Palavras que voltam ao menu principal a qualquer momento (antes de um atendente assumir). */
    private const RESTART = ['menu', 'inicio', 'voltar', '0', '#'];

    /** Tentativas com opção inválida antes de passar para um atendente. */
    private const MAX_INVALID = 3;

    /**
     * @param  callable(string): void  $reply  envia uma mensagem ao contato
     * @return bool true quando o menu tratou a mensagem
     */
    public function handle(array $channel, array $ticket, array $contact, string $text, bool $isNewTicket, callable $reply): bool
    {
        $meta = $this->db->first('conversation_metadata', ['ticket_id' => $ticket['id']], ['created_at' => 'desc']);
        $state = $meta['conversation_state'] ?? null;
        $extra = is_array($meta['metadata'] ?? null) ? $meta['metadata'] : [];

        // Coletando um dado pedido pelo menu (nome, e-mail, CPF...)
        if ($state === 'collecting' && ! $isNewTicket) {
            return $this->collect($channel, $ticket, $contact, $text, $extra, $reply);
        }

        $menu = $this->activeMenu($channel['id'], $meta['menu_id'] ?? null);
        if (! $menu) {
            return false;
        }
        $root = $this->activeMenu($channel['id'], null);

        if ($isNewTicket || (! $meta && empty($ticket['assigned_to']))) {
            $this->showMenu($root ?? $menu, $ticket, $channel, $contact, $reply, true);

            return true;
        }

        // Depois que um atendente assumiu ou a conversa foi encaminhada, o menu não intercepta mais
        $routed = ! in_array($state, self::MENU_STATES, true) || ! empty($ticket['assigned_to']);
        if (in_array(self::normalize($text), self::RESTART, true) && empty($ticket['assigned_to'])) {
            $this->showMenu($root ?? $menu, $ticket, $channel, $contact, $reply, false);

            return true;
        }
        if ($routed) {
            return false;
        }

        $item = $this->match($menu, $text);
        if (! $item) {
            $tries = (int) ($extra['invalid'] ?? 0) + 1;
            if ($tries >= self::MAX_INVALID) {
                $this->saveMeta($ticket, ['conversation_state' => 'waiting_agent', 'routed_to' => 'forward_to_agent', 'metadata' => array_merge($extra, ['invalid' => 0])]);
                $reply('👨‍💼 Vou chamar um atendente para te ajudar.');

                return true;
            }
            $this->saveMeta($ticket, ['metadata' => array_merge($extra, ['invalid' => $tries])]);
            $reply("❓ Não entendi. Responda com o número de uma opção.\n\n".$this->menuText($menu));

            return true;
        }

        $action = self::action($item['action_type'] ?? '');
        $data = is_array($item['target_data'] ?? null) ? $item['target_data'] : [];
        $this->saveMeta($ticket, [
            'channel_id' => $channel['id'],
            'contact_id' => $contact['id'],
            'menu_id' => $menu['id'],
            'menu_item_id' => $item['id'],
            'user_choice' => $text,
            'routed_via' => 'menu',
            'metadata' => array_merge($extra, ['invalid' => 0]),
        ]);

        return $this->run($action, $item, $data, $channel, $ticket, $contact, $reply);
    }

    /** Executa a ação de uma opção. */
    private function run(string $action, array $item, array $data, array $channel, array $ticket, array $contact, callable $reply): bool
    {
        switch ($action) {
            case 'forward_to_queue':
                $queue = ! empty($item['target_id']) ? $this->db->find('queues', $item['target_id']) : null;
                if (! $queue || ($queue['is_active'] ?? true) === false || $queue['tenant_id'] !== $ticket['tenant_id']) {
                    $reply('⚠️ Fila indisponível no momento.');

                    return true;
                }
                $this->db->update('tickets', $ticket['id'], ['queue_id' => $queue['id']]);
                $this->saveMeta($ticket, ['routed_to' => 'queue', 'routed_target_id' => $queue['id'], 'conversation_state' => 'routed_to_queue']);
                $name = self::text($queue['name'] ?? '') ?: self::text($item['option_label'] ?? '') ?: 'fila';
                $reply('✅ '.str_replace('{queue_name}', $name, $queue['routing_message'] ?: '🔀 Você foi direcionado para a fila {queue_name}.'));
                // Horário da fila (Filas › Horário): fora dele o cliente fica sabendo que a resposta vem depois
                if (! BusinessHours::isOpen(['business_hours' => $queue['business_hours'] ?? null])) {
                    $reply(self::text($queue['business_hours']['offline_message'] ?? '') ?: "🌙 {$name} está fora do horário agora. Sua mensagem fica na fila e respondemos assim que o setor abrir.");
                }

                return true;

            case 'forward_to_agent':
                // Atendente escolhido no menu (precisa ser da mesma empresa); sem escolha, qualquer um da fila
                $agentId = $item['target_id'] ?? ($data['agent_id'] ?? null);
                $agent = $agentId ? $this->db->find('profiles', (string) $agentId) : null;
                $values = ['status' => 'in_progress'];
                if ($agent && $agent['tenant_id'] === $ticket['tenant_id']) {
                    $values['assigned_to'] = $agent['id'];
                }
                if (! empty($data['queue_id'])) {
                    $values['queue_id'] = $data['queue_id'];
                }
                $this->db->update('tickets', $ticket['id'], $values);
                $this->saveMeta($ticket, ['routed_to' => 'agent', 'routed_target_id' => $values['assigned_to'] ?? null, 'conversation_state' => 'waiting_agent']);
                $name = $agent ? trim((string) ($agent['full_name'] ?? '')) : '';
                $reply(self::text($data['message'] ?? '') ?: ($name !== '' ? "👨‍💼 {$name} vai continuar o seu atendimento." : '👨‍💼 Encaminhando para um atendente.'));

                return true;

            case 'submenu':
                $sub = ! empty($item['target_id']) ? $this->activeMenu($channel['id'], $item['target_id']) : null;
                if (! $sub) {
                    $reply('⚠️ Opção indisponível no momento.');

                    return true;
                }
                $this->saveMeta($ticket, ['menu_id' => $sub['id'], 'menu_item_id' => $item['id'], 'conversation_state' => 'in_menu']);
                if (! empty($sub['greeting_message'])) {
                    $reply('📚 '.$sub['greeting_message']);
                }
                $subText = $this->menuText($sub);
                if ($subText !== '') {
                    $reply($subText."\n\n0. Voltar ao início");
                }

                return true;

            case 'send_message':
                $reply(self::fill(self::text($data['message'] ?? '') ?: '💬 Mensagem enviada.', $contact));

                return true;

            case 'send_file':
                $url = self::text($data['media_url'] ?? '');
                if ($url === '') {
                    $reply(self::text($data['message'] ?? '') ?: '⚠️ Arquivo indisponível no momento.');

                    return true;
                }
                // arquivo de verdade (imagem, vídeo, áudio ou documento) pelo canal
                $this->db->insert('messages', [
                    'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'is_from_contact' => false, 'status' => 'sending',
                    'content' => self::text($data['message'] ?? '') ?: '📎',
                    'media_url' => $url, 'media_type' => in_array($data['media_type'] ?? '', ['image', 'video', 'audio', 'document'], true) ? $data['media_type'] : 'document',
                ]);

                return true;

            case 'send_flow':
                // WhatsApp Flow (formulário no WhatsApp oficial), criado em Ferramentas › WhatsApp Flows
                $flow = WabaFlows::find(self::text($data['flow_id'] ?? ''));
                if (! $flow || $flow['channel_id'] !== $channel['id']) {
                    $reply(self::text($data['message'] ?? '') ?: '⚠️ Formulário indisponível no momento.');

                    return true;
                }
                try {
                    $rich = WabaFlows::richPayload($flow, self::fill(self::text($data['message'] ?? ''), $contact) ?: null);
                } catch (ChannelException) {
                    $reply('⚠️ Formulário indisponível no momento.');

                    return true;
                }
                $this->db->insert('messages', [
                    'ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'is_from_contact' => false, 'status' => 'sending',
                    'content' => $rich['message'], 'payload' => ['rich' => $rich, 'flow_name' => $flow['name']],
                ]);

                return true;

            case 'end_conversation':
                $reply(self::fill(self::text($data['message'] ?? '') ?: '👋 Conversa encerrada. Obrigado pelo contato!', $contact));
                $this->db->update('tickets', $ticket['id'], ['status' => 'closed', 'closed_at' => now()]);
                $this->saveMeta($ticket, ['conversation_state' => 'closed']);

                return true;

            case 'send_evaluation':
                $this->saveMeta($ticket, ['routed_to' => 'send_evaluation', 'conversation_state' => 'evaluation']);
                if (! app(EvaluationService::class)->send($ticket)) {
                    $reply('⭐ A pesquisa de satisfação está desativada no momento.');
                }

                return true;

            case 'collect_field':
                $field = self::text($data['field'] ?? '');
                if ($field === '') {
                    return false;
                }
                $this->saveMeta($ticket, ['conversation_state' => 'collecting', 'metadata' => ['collect' => [
                    'field' => $field, 'label' => self::text($data['label'] ?? '') ?: $field, 'validate' => $data['validate'] ?? null,
                    'next_message' => $data['next_message'] ?? null, 'next_menu_id' => $data['next_menu_id'] ?? null, 'tries' => 0,
                ]]]);
                $reply(self::fill(self::text($data['message'] ?? '') ?: 'Por favor, informe '.(self::text($data['label'] ?? '') ?: $field).':', $contact));

                return true;

            case 'add_tag':
                $tags = array_values(array_filter(array_map('trim', explode(',', (string) ($data['tags'] ?? '')))));
                if ($tags) {
                    $current = is_array($contact['tags'] ?? null) ? $contact['tags'] : [];
                    $this->db->update('contacts', $contact['id'], ['tags' => array_values(array_unique(array_merge($current, $tags)))]);
                }
                if ($msg = self::text($data['message'] ?? '')) {
                    $reply(self::fill($msg, $contact));
                }

                return true;

            case 'create_task':
                $this->db->insert('tasks', [
                    'tenant_id' => $ticket['tenant_id'], 'title' => self::fill(self::text($data['title'] ?? '') ?: 'Retornar contato de {name}', $contact),
                    'description' => 'Criada pelo menu automático (opção "'.self::text($item['option_label'] ?? '').'").',
                    'due_at' => now()->addHours(max(1, (int) ($data['due_hours'] ?? 24))), 'status' => 'pending', 'priority' => $data['priority'] ?? 'medium',
                    'assigned_to' => $data['assigned_to'] ?? null, 'contact_id' => $contact['id'], 'ticket_id' => $ticket['id'],
                ]);
                $reply(self::fill(self::text($data['message'] ?? '') ?: '✅ Recebemos sua solicitação. Vamos retornar em breve.', $contact));

                return true;

            case 'call_webhook':
                $url = self::text($data['url'] ?? '');
                if ($url !== '' && \App\Services\Events\EventBus::allowedUrl($url)) {
                    $r = app(\App\Services\Events\EventBus::class)->post($url, [
                        'event' => 'menu.option', 'tenant_id' => $ticket['tenant_id'], 'occurred_at' => now()->utc()->toIso8601String(),
                        'data' => ['ticket_id' => $ticket['id'], 'option' => self::text($item['option_label'] ?? ''), 'contact' => array_intersect_key($contact, array_flip(['id', 'name', 'phone', 'email', 'tags', 'custom_fields']))],
                    ], (string) ($data['token'] ?? ''));
                    $answer = $r['ok'] ? (json_decode((string) ($r['body'] ?? ''), true)['reply'] ?? null) : null;
                    $reply(self::fill(is_string($answer) && $answer !== '' ? $answer : (self::text($data['message'] ?? '') ?: '✅ Pronto!'), $contact));
                } else {
                    $reply('⚠️ Opção indisponível no momento.');
                }

                return true;

            case 'forward_to_bot':
            case 'assistant_gpt':
            case 'assistant_gemini':
            case 'assistant_grok':
                $fallback = [
                    'forward_to_bot' => '🤖 Transferindo para o assistente virtual.',
                    'assistant_gpt' => '🧠 Assistente acionado. Pode perguntar.',
                    'assistant_gemini' => '✨ Assistente acionado. Pode perguntar.',
                    'assistant_grok' => '🚀 Assistente acionado. Pode perguntar.',
                ][$action];
                // Agente de IA escolhido na opção (Chatbot › Agentes de IA); sem escolha, vale o agente do canal
                $this->saveMeta($ticket, ['routed_to' => $action, 'routed_target_id' => self::text($data['agent_id'] ?? '') ?: null, 'conversation_state' => $action]);
                $reply(self::text($data['message'] ?? '') ?: $fallback);

                return true;
        }

        return false;
    }

    /** Recebe a resposta do cliente para um dado pedido pelo menu e guarda no contato. */
    private function collect(array $channel, array $ticket, array $contact, string $text, array $extra, callable $reply): bool
    {
        $c = $extra['collect'] ?? [];
        $value = trim($text);
        $ok = $value !== '' && match ($c['validate'] ?? null) {
            'email' => (bool) filter_var($value, FILTER_VALIDATE_EMAIL),
            'cpf' => strlen(preg_replace('/\D/', '', $value)) === 11,
            'cnpj' => strlen(preg_replace('/\D/', '', $value)) === 14,
            'number' => is_numeric(str_replace(',', '.', $value)),
            'phone' => strlen(preg_replace('/\D/', '', $value)) >= 10,
            default => true,
        };
        if (! $ok) {
            $c['tries'] = (int) ($c['tries'] ?? 0) + 1;
            if ($c['tries'] >= self::MAX_INVALID) {
                $this->saveMeta($ticket, ['conversation_state' => 'waiting_agent', 'metadata' => []]);
                $reply('👨‍💼 Vou chamar um atendente para te ajudar.');

                return true;
            }
            $this->saveMeta($ticket, ['metadata' => ['collect' => $c]]);
            $reply('⚠️ Não parece um '.($c['label'] ?? 'valor').' válido. Tente de novo:');

            return true;
        }
        $field = (string) ($c['field'] ?? '');
        if (in_array($field, ['name', 'email', 'phone'], true)) {
            $this->db->update('contacts', $contact['id'], [$field => $value]);
        } elseif ($field !== '') {
            $this->db->mergeJson('contacts', $contact['id'], 'custom_fields', [$field => $value]);
        }
        $contact[$field] = $value;
        if (! empty($c['next_message'])) {
            $reply(self::fill((string) $c['next_message'], $contact));
        }
        $next = ! empty($c['next_menu_id']) ? $this->activeMenu($channel['id'], (string) $c['next_menu_id']) : null;
        $this->saveMeta($ticket, ['conversation_state' => 'in_menu', 'metadata' => [], 'menu_id' => $next['id'] ?? null]);
        if ($next && ($t = $this->menuText($next)) !== '') {
            $reply($t);
        } elseif (! $next && empty($c['next_message'])) {
            $reply('✅ Obrigado!');
        }

        return true;
    }

    private function showMenu(array $menu, array $ticket, array $channel, array $contact, callable $reply, bool $greet): void
    {
        if ($greet && ! empty($menu['greeting_message'])) {
            $reply('✨ '.self::fill((string) $menu['greeting_message'], $contact));
        }
        $menuText = $this->menuText($menu);
        if ($menuText !== '') {
            $reply($menuText);
        }
        $this->saveMeta($ticket, [
            'channel_id' => $channel['id'], 'contact_id' => $contact['id'], 'menu_id' => $menu['id'],
            'conversation_state' => 'in_menu', 'metadata' => [],
        ]);
    }

    private function match(array $menu, string $text): ?array
    {
        $choices = self::parseChoice($text);
        foreach ($this->items($menu) as $candidate) {
            $key = self::normalize((string) ($candidate['option_key'] ?? ''));
            $label = self::normalize(self::text($candidate['option_label'] ?? ''));
            if (in_array($key, $choices, true) || ($label !== '' && in_array($label, $choices, true))) {
                return $candidate;
            }
        }

        return null;
    }

    /** {name}, {first_name}, {email}, {phone} e campos personalizados {campo}. */
    private static function fill(string $text, array $contact): string
    {
        $name = trim((string) ($contact['name'] ?? ''));
        $vars = ['{name}' => $name, '{first_name}' => explode(' ', $name)[0] ?? '', '{email}' => (string) ($contact['email'] ?? ''), '{phone}' => (string) ($contact['phone'] ?? '')];
        foreach ((is_array($contact['custom_fields'] ?? null) ? $contact['custom_fields'] : []) as $k => $v) {
            $vars['{'.$k.'}'] = is_scalar($v) ? (string) $v : '';
        }

        return strtr($text, $vars);
    }

    /** Texto do menu ("1. Vendas\n2. Suporte"). */
    public function menuText(array $menu): string
    {
        $items = $this->items($menu);
        $queueIds = [];
        foreach ($items as $i) {
            if (self::action($i['action_type'] ?? '') === 'forward_to_queue' && ! empty($i['target_id'])) {
                $queueIds[] = $i['target_id'];
            }
        }
        $queueNames = [];
        if ($queueIds) {
            foreach ($this->db->all('queues', ['id' => array_values(array_unique($queueIds))], [], null, 'id,name') as $q) {
                $queueNames[$q['id']] = self::text($q['name'] ?? '');
            }
        }
        $lines = [];
        foreach ($items as $i) {
            $label = self::text($i['option_label'] ?? '') ?: ($queueNames[$i['target_id'] ?? ''] ?? '') ?: 'Opção';
            $lines[] = (self::text((string) ($i['option_key'] ?? '')) ?: '-').'. '.$label;
        }

        return $lines ? "📋 Escolha uma opção:\n\n".implode("\n", $lines) : '';
    }

    private function activeMenu(string $channelId, ?string $menuId): ?array
    {
        $where = ['channel_id' => $channelId, 'is_active' => true];
        if ($menuId) {
            $where['id'] = $menuId;
        }
        try {
            return $this->db->first('channel_menus', $where, ['level' => 'asc', 'position' => 'asc'], '*, menu_items(*)');
        } catch (Throwable $e) {
            Log::warning('Menu do canal indisponível: '.$e->getMessage());

            return null;
        }
    }

    private function items(array $menu): array
    {
        $items = array_values(array_filter($menu['menu_items'] ?? [], fn ($i) => ($i['is_active'] ?? true) !== false));
        usort($items, fn ($a, $b) => ($a['position'] ?? 0) <=> ($b['position'] ?? 0));

        return $items;
    }

    private function saveMeta(array $ticket, array $values): void
    {
        $current = $this->db->first('conversation_metadata', ['ticket_id' => $ticket['id']], ['created_at' => 'desc']);
        if ($current) {
            $this->db->update('conversation_metadata', $current['id'], $values);
        } else {
            // channel_id e contact_id são obrigatórios na tabela: sem eles a primeira gravação falhava
            $this->db->insert('conversation_metadata', $values + ['ticket_id' => $ticket['id'], 'channel_id' => $ticket['channel_id'], 'contact_id' => $ticket['contact_id']]);
        }
    }

    public static function normalize(string $v): string
    {
        if (class_exists(\Normalizer::class)) {
            $v = \Normalizer::normalize($v, \Normalizer::FORM_KD) ?: $v;
            $v = preg_replace('/\p{Mn}+/u', '', $v);
        } else {
            $v = strtr($v, ['á' => 'a', 'à' => 'a', 'ã' => 'a', 'â' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ú' => 'u', 'ç' => 'c', 'Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ç' => 'C', 'Ã' => 'A', 'Õ' => 'O', 'Â' => 'A', 'Ê' => 'E', 'Ô' => 'O']);
        }
        $v = str_replace("\u{20E3}", '', $v);
        $v = preg_replace('/[^\p{L}\p{N}\s._-]/u', '', $v);

        return mb_strtolower(trim((string) $v));
    }

    private static function parseChoice(string $raw): array
    {
        $clean = self::normalize($raw);
        if ($clean === '') {
            return [];
        }
        $out = [$clean];
        if (preg_match('/(\d+)/', $clean, $m) && $m[1] !== $clean) {
            $out[] = $m[1];
        }

        return array_values(array_unique($out));
    }

    private static function action(?string $type): string
    {
        $n = self::normalize((string) $type);

        return self::ACTION_ALIASES[$n] ?? $n;
    }

    private static function text(mixed $v): string
    {
        if (! is_string($v)) {
            return '';
        }
        $v = trim($v);

        return in_array(strtolower($v), ['undefined', 'null'], true) ? '' : $v;
    }
}
