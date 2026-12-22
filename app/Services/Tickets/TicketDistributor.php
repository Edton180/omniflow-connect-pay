<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tickets;

use App\Data\Store;
use App\Services\Crm\ContactWallets;
use App\Services\Channels\BusinessHours;
use Illuminate\Support\Facades\DB;

/**
 * Entrega um atendimento sem dono a um atendente da fila, conforme o modo da fila:
 * rodízio (round_robin) ou menor carga (least_busy). Só recebe quem é membro da fila e está
 * online (presença atualizada nos últimos 2 minutos) e não passou do limite de atendimentos.
 */
class TicketDistributor
{
    public const MODES = ['manual', 'round_robin', 'least_busy'];

    public const ONLINE_SECONDS = 120;

    private const OPEN = ['open', 'in_progress', 'pending'];

    /** Retorna o id do atendente escolhido (já gravado no ticket) ou null se ficou na fila. */
    public function assign(array $ticket): ?string
    {
        if (! empty($ticket['assigned_to'])) {
            return null;
        }

        return $this->give($ticket, null);
    }

    /**
     * Transbordo: o dono do ticket ficou offline com o cliente esperando. Passa para outro membro
     * online da fila e deixa uma nota interna. Retorna o novo dono ou null (ninguém disponível).
     */
    public function overflow(array $ticket): ?string
    {
        $from = (string) ($ticket['assigned_to'] ?? '');
        if ($from === '') {
            return null;
        }
        $to = $this->give($ticket, $from);
        if ($to !== null) {
            $names = DB::table('profiles')->whereIn('id', [$from, $to])->pluck('full_name', 'id');
            Store::system()->insert('messages', [
                'ticket_id' => $ticket['id'],
                'content' => sprintf('🔀 Transbordo: atendimento passou de %s para %s porque %s ficou offline com o cliente aguardando.',
                    $names[$from] ?? 'atendente', $names[$to] ?? 'atendente', $names[$from] ?? 'o atendente'),
                'is_from_contact' => false,
                'is_private' => true,
                'status' => 'sent',
            ]);
        }

        return $to;
    }

    /** Escolhe e grava o dono; $from = dono atual que está saindo (transbordo) ou null (ticket sem dono). */
    private function give(array $ticket, ?string $from): ?string
    {
        if (empty($ticket['queue_id']) || ! in_array($ticket['status'] ?? 'open', self::OPEN, true)) {
            return null;
        }

        return DB::transaction(function () use ($ticket, $from) {
            $queue = DB::table('queues')->where('id', $ticket['queue_id'])->lockForUpdate()->first();
            if (! $queue || $queue->tenant_id !== $ticket['tenant_id'] || ($queue->is_active !== null && ! $queue->is_active)
                || ! in_array($queue->distribution_mode ?? 'manual', ['round_robin', 'least_busy'], true)
                // Fila fora do horário (Filas › Horário): fica aguardando o setor abrir
                || ! BusinessHours::isOpen(['business_hours' => is_string($queue->business_hours ?? null) ? json_decode($queue->business_hours, true) : null])) {
                return null;
            }
            // Outro processo pode ter mudado o dono enquanto esperávamos a trava da fila
            $current = DB::table('tickets')->where('id', $ticket['id'])->lockForUpdate()->value('assigned_to');
            if ($current !== $from) {
                return null;
            }
            $candidates = $this->candidates($queue);
            unset($candidates[$from]);
            // Carteira: o dono do contato (nesta fila, na carteira múltipla) recebe primeiro, se estiver apto
            $owner = empty($ticket['contact_id']) ? null : ContactWallets::ownerFor((string) $ticket['contact_id'], (string) $queue->id);
            $agentId = $owner && array_key_exists($owner, $candidates)
                ? $owner
                : self::pick($queue->distribution_mode, $candidates, $queue->last_assigned_agent_id);
            if ($agentId === null) {
                return null;
            }
            DB::table('queues')->where('id', $queue->id)->update(['last_assigned_agent_id' => $agentId]);
            // Pelo Store, para valer a saudação de quem assumiu, o contador do atendente e o tempo real
            Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $agentId]);

            return $agentId;
        });
    }

    /** Atendentes aptos: id => atendimentos abertos, em ordem de id. */
    private function candidates(object $queue): array
    {
        $members = DB::table('queue_members as m')
            ->join('profiles as p', 'p.id', '=', 'm.user_id')
            ->join('user_presence as up', 'up.user_id', '=', 'm.user_id')
            ->where('m.queue_id', $queue->id)
            ->where(fn ($q) => $q->whereNull('m.is_active')->orWhere('m.is_active', true))
            ->where('p.tenant_id', $queue->tenant_id)
            ->where('up.is_online', true)
            ->where(fn ($q) => $q->whereNull('up.status')->orWhere('up.status', '!=', 'paused')) // em pausa não recebe
            ->where('up.last_seen', '>=', now()->subSeconds(self::ONLINE_SECONDS))
            ->orderBy('m.user_id')
            ->distinct()
            ->pluck('m.user_id')
            ->all();
        if (! $members) {
            return [];
        }
        $load = DB::table('tickets')
            ->where('tenant_id', $queue->tenant_id)
            ->whereIn('assigned_to', $members)
            ->whereIn('status', self::OPEN)
            ->groupBy('assigned_to')
            ->selectRaw('assigned_to, count(*) as n')
            ->pluck('n', 'assigned_to')
            ->all();
        $max = (int) ($queue->max_tickets_per_agent ?? 0);
        $out = [];
        foreach ($members as $id) {
            $n = (int) ($load[$id] ?? 0);
            if ($max <= 0 || $n < $max) {
                $out[$id] = $n;
            }
        }

        return $out;
    }

    /** Escolhe entre os candidatos (id => carga, em ordem de id). */
    public static function pick(string $mode, array $candidates, ?string $last): ?string
    {
        if (! $candidates) {
            return null;
        }
        $ids = array_keys($candidates);
        if ($mode === 'least_busy') {
            $min = min($candidates);
            // Empate: segue o rodízio entre os que têm a menor carga
            $ids = array_keys(array_filter($candidates, fn ($n) => $n === $min));
        }
        foreach ($ids as $id) {
            if ($last === null || strcmp((string) $id, $last) > 0) {
                return (string) $id;
            }
        }

        return (string) $ids[0];
    }
}
