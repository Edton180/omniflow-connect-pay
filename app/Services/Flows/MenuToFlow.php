<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Flows;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;

/**
 * Converte o menu antigo de um canal (channel_menus + menu_items) num fluxo do robô com o mesmo
 * comportamento. Depois da conversão o menu fica desligado (os dados continuam no banco).
 */
class MenuToFlow
{
    private array $nodes = [];

    private array $edges = [];

    /** Converte todos os canais com menu ligado. @return int fluxos criados */
    public static function convertAll(): int
    {
        $done = 0;
        foreach (DB::table('channel_menus')->where('is_active', true)->distinct()->pluck('channel_id') as $channelId) {
            $done += (new self)->convert((string) $channelId) ? 1 : 0;
        }

        return $done;
    }

    public function convert(string $channelId): ?string
    {
        $channel = DB::table('channels')->where('id', $channelId)->first(['id', 'tenant_id', 'name']);
        $menus = DB::table('channel_menus')->where('channel_id', $channelId)->where('is_active', true)->orderBy('level')->orderBy('position')->get()->keyBy('id');
        if (! $channel || $menus->isEmpty()) {
            return null;
        }
        $items = DB::table('menu_items')->whereIn('menu_id', $menus->keys())->where(fn ($q) => $q->whereNull('is_active')->orWhere('is_active', true))
            ->orderBy('position')->get()->groupBy('menu_id');
        $queues = DB::table('queues')->where('tenant_id', $channel->tenant_id)->pluck('name', 'id');

        $this->add('start', 'start', []);
        $root = $menus->first(fn ($m) => empty($m->parent_menu_id)) ?? $menus->first();
        $this->link('start', $this->menu($root, $menus, $items, $queues, true));

        $id = Schema::newId();
        DB::table('flows')->insert([
            'id' => $id, 'tenant_id' => $channel->tenant_id, 'name' => mb_substr('Menu do canal '.$channel->name, 0, 190),
            'description' => 'Criado a partir do menu antigo do canal.', 'is_active' => true, 'trigger_type' => 'new_ticket', 'trigger_value' => '',
            'channel_ids' => json_encode([$channelId]), 'nodes' => json_encode($this->layout()), 'edges' => json_encode($this->edges),
            'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('channel_menus')->where('channel_id', $channelId)->update(['is_active' => false, 'updated_at' => now()]);

        return $id;
    }

    /** Bloco de menu (com a saudação antes, no menu principal) e as ações de cada opção. Devolve o primeiro bloco. */
    private function menu(object $menu, $menus, $items, $queues, bool $root): string
    {
        $menuId = 'menu-'.$menu->id;
        if (isset($this->nodes[$menuId])) {
            return $this->nodes[$menuId]['entry'];
        }
        $opts = array_values(($items[$menu->id] ?? collect())->all());
        $options = array_map(fn ($o) => ['id' => substr((string) $o->id, 0, 8), 'label' => trim((string) $o->option_label) ?: (string) ($queues[$o->target_id] ?? 'Opção')], $opts);
        $this->add($menuId, 'menu', ['style' => 'text', 'text' => $root ? '📋 Escolha uma opção:' : '📋 Escolha uma opção (0 volta ao início):', 'options' => $options]);
        $entry = $menuId;
        if (trim((string) $menu->greeting_message) !== '') {
            $entry = 'greet-'.$menu->id;
            $this->add($entry, 'message', ['text' => ($root ? '✨ ' : '📚 ').$menu->greeting_message]);
            $this->link($entry, $menuId);
        }
        $this->nodes[$menuId]['entry'] = $entry;

        foreach ($opts as $i => $o) {
            $handle = $options[$i]['id'];
            $data = json_decode((string) ($o->target_data ?? ''), true) ?: [];
            $msg = trim((string) ($data['message'] ?? ''));
            $id = 'item-'.$o->id;
            $back = fn (string $from) => $this->link($from, $menuId);
            switch (self::action((string) $o->action_type)) {
                case 'submenu':
                    $sub = $menus[$o->target_id] ?? null;
                    $sub ? $this->link($menuId, $this->menu($sub, $menus, $items, $queues, false), $handle) : $this->say($menuId, $handle, $id, '⚠️ Opção indisponível no momento.');
                    break;
                case 'forward_to_queue':
                    $this->add($id, 'queue', ['queue_id' => $o->target_id, 'text' => $msg ?: '🔀 Você foi direcionado para a fila {queue_name}.']);
                    $this->link($menuId, $id, $handle);
                    break;
                case 'forward_to_agent':
                    $this->add($id, 'agent', ['agent_id' => $o->target_id ?: ($data['agent_id'] ?? null), 'text' => $msg ?: '👨‍💼 Encaminhando para um atendente.']);
                    $this->link($menuId, $id, $handle);
                    break;
                case 'send_message':
                    $back($this->say($menuId, $handle, $id, $msg ?: '💬 Mensagem enviada.'));
                    break;
                case 'send_file':
                    $this->add($id, 'media', ['url' => $data['media_url'] ?? '', 'media_type' => $data['media_type'] ?? 'document', 'caption' => $msg]);
                    $this->link($menuId, $id, $handle);
                    $back($id);
                    break;
                case 'send_flow':
                    $this->add($id, 'waba_form', ['flow_id' => $data['flow_id'] ?? '', 'text' => $msg]);
                    $this->link($menuId, $id, $handle);
                    break;
                case 'end_conversation':
                    $this->add($id, 'end', ['text' => $msg ?: '👋 Conversa encerrada. Obrigado pelo contato!']);
                    $this->link($menuId, $id, $handle);
                    break;
                case 'send_evaluation':
                    $this->add($id, 'evaluation', []);
                    $this->link($menuId, $id, $handle);
                    break;
                case 'collect_field':
                    $field = (string) ($data['field'] ?? 'resposta');
                    $this->add($id, 'question', ['text' => $msg ?: 'Por favor, informe '.(($data['label'] ?? '') ?: $field).':', 'variable' => $field,
                        'save_to' => in_array($field, ['name', 'email', 'phone'], true) ? $field : 'custom:'.$field, 'validate' => $data['validate'] ?? '']);
                    $this->link($menuId, $id, $handle);
                    $last = $id;
                    if (trim((string) ($data['next_message'] ?? '')) !== '') {
                        $this->add($id.'-ok', 'message', ['text' => $data['next_message']]);
                        $this->link($id, $id.'-ok');
                        $last = $id.'-ok';
                    }
                    $next = ! empty($data['next_menu_id']) ? ($menus[$data['next_menu_id']] ?? null) : null;
                    $next ? $this->link($last, $this->menu($next, $menus, $items, $queues, false)) : ($last === $id && $this->say($id, null, $id.'-ok', '✅ Obrigado!'));
                    break;
                case 'add_tag':
                    $this->add($id, 'tag', ['tags' => $data['tags'] ?? '']);
                    $this->link($menuId, $id, $handle);
                    $back($msg !== '' ? $this->say($id, null, $id.'-msg', $msg) : $id);
                    break;
                case 'create_task':
                    $this->add($id, 'task', ['text' => $data['title'] ?? '', 'hours' => (int) ($data['due_hours'] ?? 24), 'priority' => $data['priority'] ?? 'medium', 'agent_id' => $data['assigned_to'] ?? null]);
                    $this->link($menuId, $id, $handle);
                    $back($this->say($id, null, $id.'-msg', $msg ?: '✅ Recebemos sua solicitação. Vamos retornar em breve.'));
                    break;
                case 'call_webhook':
                    $this->add($id, 'webhook', ['method' => 'POST', 'url' => $data['url'] ?? '', 'variable' => 'resposta_webhook', 'path' => 'reply']);
                    $this->link($menuId, $id, $handle);
                    $this->say($id, 'ok', $id.'-ok', '{resposta_webhook}');
                    $this->say($id, 'fail', $id.'-fail', $msg ?: '⚠️ Opção indisponível no momento.');
                    break;
                case 'ai':
                    $this->add($id, 'ai', ['ai_agent_id' => $data['agent_id'] ?? null, 'text' => $msg ?: '🤖 Transferindo para o assistente virtual.']);
                    $this->link($menuId, $id, $handle);
                    break;
                default:
                    $this->say($menuId, $handle, $id, $msg ?: '⚠️ Opção indisponível no momento.');
            }
        }

        return $entry;
    }

    private static function action(string $type): string
    {
        $type = ['queue' => 'forward_to_queue', 'message' => 'send_message', 'file' => 'send_file', 'webhook' => 'call_webhook', 'flow' => 'send_flow'][$type] ?? $type;

        return in_array($type, ['forward_to_bot', 'assistant', 'assistant_gpt', 'assistant_gemini', 'assistant_grok'], true) ? 'ai' : $type;
    }

    private function say(string $from, ?string $handle, string $id, string $text): string
    {
        $this->add($id, 'message', ['text' => $text]);
        $this->link($from, $id, $handle);

        return $id;
    }

    private function add(string $id, string $type, array $data): void
    {
        $this->nodes[$id] = ['id' => $id, 'type' => $type, 'data' => $data];
    }

    private function link(string $source, string $target, ?string $handle = null): void
    {
        $this->edges[] = ['id' => Schema::newId(), 'source' => $source, 'target' => $target] + ($handle !== null ? ['sourceHandle' => $handle] : []);
    }

    /** Camadas a partir do Início, para o desenho abrir organizado no editor. */
    private function layout(): array
    {
        $level = ['start' => 0];
        $queue = ['start'];
        while ($queue) {
            $id = array_shift($queue);
            foreach ($this->edges as $e) {
                if ($e['source'] === $id && ! isset($level[$e['target']])) {
                    $level[$e['target']] = $level[$id] + 1;
                    $queue[] = $e['target'];
                }
            }
        }
        $rows = [];
        $out = [];
        foreach ($this->nodes as $id => $n) {
            $l = $level[$id] ?? 0;
            $rows[$l] = ($rows[$l] ?? 0) + 1;
            unset($n['entry']);
            $out[] = $n + ['position' => ['x' => ($rows[$l] - 1) * 300, 'y' => $l * 200]];
        }

        return $out;
    }
}
