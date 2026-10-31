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
        'webhook' => 'send_message',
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
    public function handle(array $channel, array $ticket, array $contact, string $text, bool $isNewTicket, callable $reply): bool
    {
        $meta = $this->db->first('conversation_metadata', ['ticket_id' => $ticket['id']], ['created_at' => 'desc']);
        $menu = $this->activeMenu($channel['id'], $meta['menu_id'] ?? null);
        if (! $menu) {
            return false;
        }

        if ($isNewTicket) {
            if (! empty($menu['greeting_message'])) {
                $reply('✨ '.str_replace('{name}', (string) ($contact['name'] ?? ''), $menu['greeting_message']));
            }
            $menuText = $this->menuText($menu);
            if ($menuText !== '') {
                $reply($menuText);
            }
            $this->saveMeta($ticket['id'], [
                'channel_id' => $channel['id'],
                'contact_id' => $contact['id'],
                'menu_id' => $menu['id'],
                'conversation_state' => 'in_menu',
            ]);

            return true;
        }

        $choices = self::parseChoice($text);
        if (! $choices) {
            return false;
        }
        $item = null;
        foreach ($this->items($menu) as $candidate) {
            $key = self::normalize((string) ($candidate['option_key'] ?? ''));
            $label = self::normalize(self::text($candidate['option_label'] ?? ''));
            if (in_array($key, $choices, true) || ($label !== '' && in_array($label, $choices, true))) {
                $item = $candidate;
                break;
            }
        }
        if (! $item) {
            return false;
        }

        $action = self::action($item['action_type'] ?? '');
        $data = is_array($item['target_data'] ?? null) ? $item['target_data'] : [];
        $this->saveMeta($ticket['id'], [
            'channel_id' => $channel['id'],
            'contact_id' => $contact['id'],
            'menu_id' => $menu['id'],
            'menu_item_id' => $item['id'],
            'user_choice' => $text,
            'routed_via' => 'menu',
        ]);

        switch ($action) {
            case 'forward_to_queue':
                $queue = ! empty($item['target_id']) ? $this->db->find('queues', $item['target_id']) : null;
                if (! $queue || ($queue['is_active'] ?? true) === false) {
                    $reply('⚠️ Fila indisponível no momento.');

                    return true;
                }
                $this->db->update('tickets', $ticket['id'], ['queue_id' => $queue['id']]);
                $this->saveMeta($ticket['id'], ['routed_to' => 'queue', 'routed_target_id' => $queue['id'], 'conversation_state' => 'routed_to_queue']);
                $name = self::text($queue['name'] ?? '') ?: self::text($item['option_label'] ?? '') ?: 'fila';
                $reply('✅ '.str_replace('{queue_name}', $name, $queue['routing_message'] ?: '🔀 Você foi direcionado para a fila {queue_name}.'));

                return true;

            case 'submenu':
                $sub = ! empty($item['target_id']) ? $this->activeMenu($channel['id'], $item['target_id']) : null;
                if ($sub) {
                    $this->saveMeta($ticket['id'], ['menu_id' => $sub['id'], 'menu_item_id' => $item['id']]);
                    if (! empty($sub['greeting_message'])) {
                        $reply('📚 '.$sub['greeting_message']);
                    }
                    $subText = $this->menuText($sub);
                    if ($subText !== '') {
                        $reply($subText);
                    }

                    return true;
                }

                return false;

            case 'send_message':
                $reply($data['message'] ?? '💬 Mensagem enviada.');

                return true;

            case 'send_file':
                $msg = $data['message'] ?? '📎 Arquivo solicitado.';
                $reply(! empty($data['media_url']) ? $msg."\n".$data['media_url'] : $msg);

                return true;

            case 'end_conversation':
                $this->db->update('tickets', $ticket['id'], ['status' => 'closed', 'closed_at' => now()]);
                $this->saveMeta($ticket['id'], ['conversation_state' => 'closed']);
                $reply($data['message'] ?? '👋 Conversa encerrada. Obrigado pelo contato!');

                return true;

            case 'forward_to_agent':
            case 'forward_to_bot':
            case 'assistant_gpt':
            case 'assistant_gemini':
            case 'assistant_grok':
            case 'send_evaluation':
                $fallback = [
                    'forward_to_agent' => '👨‍💼 Encaminhando para um atendente.',
                    'forward_to_bot' => '🤖 Transferindo para o assistente virtual.',
                    'assistant_gpt' => '🧠 Assistente acionado. Pode perguntar.',
                    'assistant_gemini' => '✨ Assistente acionado. Pode perguntar.',
                    'assistant_grok' => '🚀 Assistente acionado. Pode perguntar.',
                    'send_evaluation' => '⭐ Avalie nosso atendimento de 1 a 5.',
                ][$action];
                $this->saveMeta($ticket['id'], ['routed_to' => $action, 'conversation_state' => $action === 'forward_to_agent' ? 'waiting_agent' : $action]);
                $reply($data['message'] ?? $fallback);

                return true;
        }

        return false;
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

    private function saveMeta(string $ticketId, array $values): void
    {
        $current = $this->db->first('conversation_metadata', ['ticket_id' => $ticketId], ['created_at' => 'desc']);
        if ($current) {
            $this->db->update('conversation_metadata', $current['id'], $values);
        } else {
            $this->db->insert('conversation_metadata', $values + ['ticket_id' => $ticketId]);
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
