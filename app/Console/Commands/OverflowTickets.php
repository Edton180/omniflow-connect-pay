<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Data\Store;
use App\Services\Tickets\TicketDistributor;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Transbordo (Filas › Editar › Transbordo): atendimento cujo dono está offline há mais que o tempo
 * da fila, com a última mensagem vinda do cliente, passa para outro membro online da fila.
 */
class OverflowTickets extends Command
{
    protected $signature = 'tickets:overflow {--limite=200 : Máximo de atendimentos por rodada}';

    protected $description = 'Passa para outro atendente online os atendimentos cujo dono ficou offline com o cliente esperando';

    public function handle(TicketDistributor $distributor): int
    {
        $limit = max(1, (int) $this->option('limite'));
        $moved = 0;
        $queues = DB::table('queues')->where('overflow_minutes', '>', 0)
            ->whereIn('distribution_mode', ['round_robin', 'least_busy'])->get(['id', 'overflow_minutes']);
        foreach ($queues as $queue) {
            $cutoff = now()->utc()->subMinutes((int) $queue->overflow_minutes)->format('Y-m-d H:i:s.u');
            $ids = DB::table('tickets as t')
                ->where('t.queue_id', $queue->id)
                ->whereIn('t.status', ['open', 'in_progress', 'pending'])
                ->whereNotNull('t.assigned_to')
                ->whereNull('t.paused_at') // pausado fica com quem pausou
                // Dono sem sinal de presença dentro do tempo da fila (ao sair, last_seen marca a hora em que saiu)
                ->whereNotExists(fn ($q) => $q->from('user_presence as up')
                    ->whereColumn('up.user_id', 't.assigned_to')
                    ->where('up.last_seen', '>=', $cutoff))
                ->orderBy('t.updated_at')
                ->limit($limit)
                ->pluck('t.id');
            foreach ($ids as $id) {
                $ticket = Store::system()->find('tickets', $id);
                if ($ticket && $this->waitingForAgent($id) && $distributor->overflow($ticket) !== null) {
                    $moved++;
                }
            }
        }
        if ($moved > 0 || $this->output->isVerbose()) {
            $this->info("{$moved} atendimento(s) transferido(s) por transbordo.");
        }

        return self::SUCCESS;
    }

    /** A última mensagem visível ao cliente é dele (ele está esperando resposta). */
    private function waitingForAgent(string $ticketId): bool
    {
        return (bool) DB::table('messages')
            ->where('ticket_id', $ticketId)
            ->where(fn ($q) => $q->whereNull('is_private')->orWhere('is_private', false))
            ->whereNull('deleted_at')
            ->orderByDesc('created_at')
            ->value('is_from_contact');
    }
}
