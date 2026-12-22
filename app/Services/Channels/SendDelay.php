<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use Illuminate\Support\Facades\DB;

/**
 * Tempo de segurança: a mensagem que o atendente digita fica alguns segundos
 * esperando antes de ir ao canal, com o botão "Cancelar envio" na conversa.
 * Com o agrupamento ligado, textos seguidos do mesmo atendente na mesma conversa
 * saem como uma única mensagem (cada nova mensagem reinicia a contagem).
 *
 * A espera fica em payload.hold_until (UTC). Só vale com fila de verdade: com a
 * fila "sync" o Laravel ignora o atraso, então a mensagem sai na hora.
 */
class SendDelay
{
    public const MAX_SECONDS = 60;

    /** Antes de gravar: marca a espera nas mensagens digitadas por um atendente. */
    public static function hold(array $row): array
    {
        if (($row['status'] ?? null) !== 'sending' || empty($row['sender_id']) || ! empty($row['is_private'])
            || ! empty($row['is_from_contact']) || empty($row['ticket_id']) || config('queue.default') === 'sync') {
            return $row;
        }
        $tenant = DB::table('tickets')->join('tenants', 'tenants.id', '=', 'tickets.tenant_id')
            ->where('tickets.id', $row['ticket_id'])->first(['tenants.send_delay_seconds', 'tenants.send_delay_group']);
        $seconds = min(self::MAX_SECONDS, (int) ($tenant->send_delay_seconds ?? 0));
        if ($seconds <= 0) {
            return $row;
        }
        $payload = self::payload($row['payload'] ?? null);
        $until = now()->utc()->addSeconds($seconds);
        $payload['hold_until'] = $until->format('Y-m-d\TH:i:s\Z');
        $payload['hold_seconds'] = $seconds;
        if (! empty($tenant->send_delay_group) && self::groupable($row, $payload)) {
            $payload['hold_group'] = true;
            // Nova mensagem no grupo: as anteriores que ainda esperam passam a sair junto com ela
            foreach (self::pendingGroup($row['ticket_id'], $row['sender_id']) as $other) {
                // Pelo Store, para a tela receber a nova contagem em tempo real
                Store::system()->update('messages', $other->id, ['payload' => ['hold_until' => $payload['hold_until']] + self::payload($other->payload)]);
            }
        }
        $row['payload'] = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        return $row;
    }

    /** Segundos que ainda faltam para a mensagem poder sair (0 = pode enviar). */
    public static function remaining(array $message): int
    {
        $until = self::payload($message['payload'] ?? null)['hold_until'] ?? null;
        if (! $until) {
            return 0;
        }

        return max(0, (int) ceil((strtotime($until) - microtime(true))));
    }

    /**
     * Na hora do envio: tira a mensagem da espera e junta os textos do grupo nela.
     * Retorna null quando ela foi cancelada ou quando a primeira do grupo é quem envia.
     *
     * @return array{text: string, ids: list<string>}|null
     */
    public static function group(array $message): ?array
    {
        $payload = self::payload($message['payload'] ?? null);
        if (empty($payload['hold_group'])) {
            return self::claim($message) ? ['text' => (string) $message['content'], 'ids' => []] : null;
        }
        $group = self::pendingGroup($message['ticket_id'], $message['sender_id']);
        if (! $group || $group[0]->id !== $message['id'] || ! self::claim($message)) {
            return null;
        }
        $ids = array_map(fn ($m) => $m->id, array_slice($group, 1));
        if (! $ids) {
            return ['text' => (string) $message['content'], 'ids' => []];
        }
        // Reserva as outras (as canceladas no meio do caminho ficam de fora) para nenhuma sair em dobro
        DB::table('messages')->whereIn('id', $ids)->where('status', 'sending')->update(['status' => 'grouped']);
        $others = DB::table('messages')->whereIn('id', $ids)->where('status', 'grouped')
            ->orderBy('created_at')->orderBy('id')->get(['id', 'content'])->all();

        return [
            'text' => implode("\n", [(string) $message['content'], ...array_map(fn ($m) => (string) $m->content, $others)]),
            'ids' => array_map(fn ($m) => $m->id, $others),
        ];
    }

    /**
     * Tira a mensagem do tempo de segurança na hora de enviar. Falso se ela foi cancelada
     * antes: o cancelamento só vale para mensagens que ainda têm hold_until.
     */
    public static function claim(array $message): bool
    {
        $payload = self::payload($message['payload'] ?? null);
        if (isset($payload['held'])) {
            return false; // outro job já tirou esta mensagem da espera e está enviando
        }
        if (empty($payload['hold_until'])) {
            return true;
        }
        $payload['held'] = $payload['hold_seconds'] ?? true;
        unset($payload['hold_until']);

        // Um só vencedor: o segundo job que tentar já encontra "held" gravado e não envia
        return DB::table('messages')->where('id', $message['id'])->where('status', 'sending')
            ->where('payload', 'not like', '%"held"%')
            ->update(['payload' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]) > 0;
    }

    /** Depois de cancelar uma do grupo: a próxima que espera passa a ser quem envia o grupo. */
    public static function resume(string $ticketId, string $senderId): void
    {
        $next = self::pendingGroup($ticketId, $senderId)[0] ?? null;
        if ($next) {
            ChannelManager::queue($next->id, self::remaining(['payload' => $next->payload]));
        }
    }

    public static function payload(mixed $raw): array
    {
        return is_array($raw) ? $raw : (json_decode((string) $raw, true) ?: []);
    }

    private static function groupable(array $row, array $payload): bool
    {
        return empty($row['media_url']) && empty($payload['rich']) && empty($payload['reply_to_message_id']);
    }

    /** Textos do atendente que ainda esperam na conversa, do mais antigo para o mais novo. */
    private static function pendingGroup(string $ticketId, string $senderId): array
    {
        return DB::table('messages')->where('ticket_id', $ticketId)->where('sender_id', $senderId)
            ->where('status', 'sending')->whereNull('deleted_at')->whereNull('media_url')
            ->orderBy('created_at')->orderBy('id')->get(['id', 'content', 'payload'])
            ->filter(fn ($m) => ! empty(self::payload($m->payload)['hold_group']))
            ->values()->all();
    }
}
