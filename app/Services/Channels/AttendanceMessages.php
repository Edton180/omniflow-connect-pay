<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use Illuminate\Support\Facades\DB;

/**
 * Mensagens automáticas do atendimento, configuradas por canal (Canais › Configurar › Atendimento,
 * em chatbot_config):
 *
 * - accept_message: quando um atendente assume a conversa ("Olá, sou {atendente}...");
 * - transfer_message: quando a conversa passa para outro atendente ou outra fila;
 * - queue_position_message: posição do cliente na fila de espera, ao abrir a conversa sem atendente;
 * - close_message: despedida ao encerrar o atendimento;
 * - auto_close_minutes / auto_close_message: encerra sozinho a conversa sem resposta do cliente;
 * - default_reply_message / default_media_reply_message: resposta padrão quando nada nem ninguém
 *   respondeu a mensagem (no máximo uma a cada DEFAULT_REPLY_MINUTES por conversa);
 * - require_tag_to_close: só deixa o atendente encerrar com o contato etiquetado.
 *
 * Marcas: {nome} (cliente), {atendente}, {fila}, {posicao}, {protocolo}. Campo vazio = nada é enviado.
 */
class AttendanceMessages
{
    public const OPEN = ['open', 'in_progress', 'pending'];

    /** Intervalo mínimo entre duas respostas padrão na mesma conversa. */
    public const DEFAULT_REPLY_MINUTES = 30;

    public function __construct(private ChannelManager $channels) {}

    /** Mudou o atendente ou a fila: saudação de quem assumiu e/ou aviso de transferência. */
    public function onTicketChanged(array $ticket, array $old): void
    {
        if (! in_array($ticket['status'] ?? null, self::OPEN, true)) {
            return;
        }
        $config = $this->config($ticket);
        if (! $config) {
            return;
        }
        $agentChanged = ! empty($ticket['assigned_to']) && ($ticket['assigned_to'] ?? null) !== ($old['assigned_to'] ?? null);
        $queueChanged = ! empty($old['queue_id']) && ($ticket['queue_id'] ?? null) !== ($old['queue_id'] ?? null);
        $transferred = $queueChanged || ($agentChanged && ! empty($old['assigned_to']));

        if ($transferred && ($text = $this->text($config, 'transfer_message')) !== '') {
            $this->send($ticket, $text);
        }
        if ($agentChanged && ($text = $this->text($config, 'accept_message')) !== '') {
            $this->send($ticket, $text);
        }
    }

    /** Conversa nova sem atendente: avisa a posição na fila de espera. */
    public function onTicketOpened(array $ticket): void
    {
        if (! empty($ticket['assigned_to'])) {
            return;
        }
        $config = $this->config($ticket);
        if (! $config || ($text = $this->text($config, 'queue_position_message')) === '') {
            return;
        }
        $this->send($ticket, $text);
    }

    /**
     * Mensagem do cliente sem resposta do robô e sem atendente: resposta padrão do canal (a de
     * mídia quando ele mandou só um arquivo). Não repete antes de DEFAULT_REPLY_MINUTES.
     */
    public function defaultReply(array $ticket, bool $mediaOnly = false): void
    {
        if (! empty($ticket['assigned_to']) || ! in_array($ticket['status'] ?? null, self::OPEN, true)) {
            return;
        }
        $config = $this->config($ticket);
        if (! $config) {
            return;
        }
        $text = $mediaOnly ? $this->text($config, 'default_media_reply_message') : '';
        $text = $text !== '' ? $text : $this->text($config, 'default_reply_message');
        if ($text === '') {
            return;
        }
        $state = self::state(['bot_state' => DB::table('tickets')->where('id', $ticket['id'])->value('bot_state')]);
        $last = (int) ($state['default_reply_at'] ?? 0);
        if ($last > 0 && time() - $last < self::DEFAULT_REPLY_MINUTES * 60) {
            return;
        }
        DB::table('tickets')->where('id', $ticket['id'])->update(['bot_state' => json_encode(array_merge($state, ['default_reply_at' => time()]))]);
        $this->send($ticket, $text);
    }

    /**
     * O canal exige etiqueta para encerrar e o contato não tem nenhuma? Devolve o aviso para o
     * atendente, ou null quando pode encerrar.
     */
    public function closeBlockedReason(array $ticket): ?string
    {
        $config = $this->config($ticket);
        if (! $config || empty($config['require_tag_to_close'])) {
            return null;
        }
        $tags = DB::table('contacts')->where('id', $ticket['contact_id'])->value('tags');
        $tags = is_array($tags) ? $tags : (json_decode((string) $tags, true) ?: []);

        return array_filter(array_map('trim', array_map('strval', $tags))) ? null
            : 'Este canal exige uma etiqueta no contato para encerrar o atendimento. Adicione uma etiqueta e encerre de novo.';
    }

    /** Atendimento encerrado: despedida (antes da pesquisa de satisfação, quando houver). */
    public function onTicketClosed(array $ticket, bool $automatic = false): void
    {
        $config = $this->config($ticket);
        if (! $config) {
            return;
        }
        $key = $automatic && $this->text($config, 'auto_close_message') !== '' ? 'auto_close_message' : 'close_message';
        if (($text = $this->text($config, $key)) !== '') {
            $this->send($ticket, $text);
        }
    }

    /**
     * Encerra as conversas abertas cujo canal tem auto_close_minutes e cujo cliente não escreve há
     * esse tempo, contado da última mensagem da conversa. Devolve quantas foram encerradas.
     */
    public function autoClose(int $limit = 200): int
    {
        $closed = 0;
        $channels = DB::table('channels')->whereNotNull('chatbot_config')->get(['id', 'chatbot_config']);
        foreach ($channels as $row) {
            $cfg = json_decode((string) $row->chatbot_config, true) ?: [];
            $minutes = (int) ($cfg['auto_close_minutes'] ?? 0);
            if ($minutes <= 0) {
                continue;
            }
            $cutoff = now()->utc()->subMinutes($minutes)->format('Y-m-d H:i:s.u');
            $tickets = DB::table('tickets')
                ->where('channel_id', $row->id)
                ->whereIn('status', self::OPEN)
                ->whereNull('paused_at') // pausado não encerra sozinho
                ->where('updated_at', '<', $cutoff)
                ->limit($limit - $closed)
                ->pluck('id');
            foreach ($tickets as $id) {
                $last = DB::table('messages')->where('ticket_id', $id)->max('created_at');
                if ($last && $last >= $cutoff) {
                    continue;
                }
                $db = Store::system();
                $ticket = $db->find('tickets', (string) $id);
                if (! $ticket) {
                    continue;
                }
                $this->onTicketClosed($ticket, true);
                // Sem a despedida de novo: o fechamento pelo sistema marca o ticket antes dos ganchos
                $db->update('tickets', $ticket['id'], ['status' => 'closed', 'closed_at' => now()->utc()->format('Y-m-d H:i:s.u'), 'bot_state' => array_merge((array) ($ticket['bot_state'] ?? []), ['auto_closed' => true])]);
                $closed++;
            }
            if ($closed >= $limit) {
                break;
            }
        }

        return $closed;
    }

    /** O ticket foi encerrado pela rotina automática (a despedida já foi enviada)? */
    public static function autoClosed(array $ticket): bool
    {
        return ! empty(self::state($ticket)['auto_closed']);
    }

    /**
     * Encerrado como atendimento oculto ("Enviar e encerrar"): a tela grava bot_state.hidden_at
     * no mesmo update que encerra. Sem despedida nem pesquisa; só vale para esse encerramento.
     */
    public static function hiddenClose(array $new, array $old): bool
    {
        $at = self::state($new)['hidden_at'] ?? null;

        return ! empty($at) && $at !== (self::state($old)['hidden_at'] ?? null);
    }

    private static function state(array $ticket): array
    {
        return is_array($ticket['bot_state'] ?? null) ? $ticket['bot_state'] : (json_decode((string) ($ticket['bot_state'] ?? ''), true) ?: []);
    }

    private function config(array $ticket): ?array
    {
        $channel = $this->channels->channelFor($ticket);
        if (! $channel || ! ChannelManager::supports($channel['type'] ?? null) || empty($ticket['contact_id'])) {
            return null;
        }
        $cfg = $channel['chatbot_config'] ?? null;
        $cfg = is_array($cfg) ? $cfg : (json_decode((string) $cfg, true) ?: []);

        return $cfg + ['_channel' => $channel];
    }

    private function text(array $config, string $key): string
    {
        return trim((string) ($config[$key] ?? ''));
    }

    private function send(array $ticket, string $template): void
    {
        $this->channels->reply($ticket, $this->fill($template, $ticket));
    }

    private function fill(string $template, array $ticket): string
    {
        $contact = DB::table('contacts')->where('id', $ticket['contact_id'] ?? null)->value('name');
        $agent = ! empty($ticket['assigned_to']) ? DB::table('profiles')->where('id', $ticket['assigned_to'])->value('full_name') : null;
        $queue = ! empty($ticket['queue_id']) ? DB::table('queues')->where('id', $ticket['queue_id'])->value('name') : null;
        $vars = [
            '{nome}' => (string) ($contact ?? ''),
            '{name}' => (string) ($contact ?? ''),
            '{atendente}' => (string) ($agent ?? ''),
            '{fila}' => (string) ($queue ?? ''),
            '{protocolo}' => strtoupper(substr((string) $ticket['id'], 0, 8)),
        ];
        if (str_contains($template, '{posicao}')) {
            $vars['{posicao}'] = (string) $this->position($ticket);
        }

        return trim(strtr($template, $vars));
    }

    /** Posição na fila: conversas abertas sem atendente da mesma fila (ou do canal), mais antigas primeiro. */
    public function position(array $ticket): int
    {
        $q = DB::table('tickets')
            ->where('tenant_id', $ticket['tenant_id'])
            ->whereIn('status', self::OPEN)
            ->whereNull('assigned_to')
            ->where('created_at', '<=', $ticket['created_at'] ?? now()->utc()->format('Y-m-d H:i:s.u'));
        ! empty($ticket['queue_id'])
            ? $q->where('queue_id', $ticket['queue_id'])
            : $q->where('channel_id', $ticket['channel_id'] ?? null);

        return max(1, $q->count());
    }
}
