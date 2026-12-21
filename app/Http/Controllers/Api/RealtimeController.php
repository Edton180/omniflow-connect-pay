<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\Access;
use App\Data\Schema;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Atualizações em tempo real por consulta periódica: a interface pergunta
 * "o que mudou desde o evento N" nas tabelas que está acompanhando.
 * Os eventos são gravados pelos gatilhos em realtime_events.
 */
class RealtimeController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);

        $tables = array_values(array_filter(
            array_map('trim', explode(',', (string) $request->query('tables', ''))),
            fn ($t) => $t !== '' && Schema::has($t),
        ));
        $since = (int) $request->query('since', 0);

        // Primeira chamada: só devolve o ponto de partida
        if ($since <= 0) {
            return response()->json(['cursor' => (int) DB::table('realtime_events')->max('id'), 'events' => []]);
        }
        if (! $tables) {
            return response()->json(['cursor' => $since, 'events' => []]);
        }

        $q = DB::table('realtime_events')->where('id', '>', $since)->whereIn('table_name', $tables)->orderBy('id')->limit(500);
        if (! $viewer->isSuperAdmin) {
            $q->where(function ($w) use ($viewer) {
                $w->whereIn('tenant_id', $viewer->tenantIds ?: ['-'])->orWhereNull('tenant_id');
            });
        }
        $events = $q->get();
        $cursor = $events->isEmpty() ? $since : (int) $events->last()->id;

        $out = [];
        foreach ($events as $e) {
            $record = json_decode((string) $e->record, true) ?: [];
            $old = json_decode((string) $e->old_record, true) ?: [];
            // Eventos sem empresa: confere a regra de leitura da tabela no registro
            // Atendimentos e mensagens: só os que a regra de visibilidade da empresa deixa este usuário ver
            // (a mensagem segue o atendimento dela; atendimento apagado só leva o id para sumir da lista)
            [$checkTable, $checkRow] = match (true) {
                $e->table_name === 'messages' => ['tickets', ['id' => ($record ?: $old)['ticket_id'] ?? null]],
                $e->table_name === 'tickets' && strtoupper((string) $e->event) === 'DELETE' => [null, []],
                $e->table_name === 'tickets', $e->tenant_id === null => [$e->table_name, $record ?: $old],
                default => [null, []],
            };
            // Atendimento apagado: quem não é administrador recebe só o id, nunca a linha antiga inteira
            if ($e->table_name === 'tickets' && $checkTable === null && ! $viewer->isSuperAdmin && ! in_array($e->tenant_id, $viewer->adminTenantIds, true)) {
                $old = array_intersect_key($old, ['id' => true]);
            }
            if ($checkTable && ! $viewer->isSuperAdmin && ! in_array($e->tenant_id, $viewer->adminTenantIds, true) && ! $this->visible($checkTable, $checkRow, $viewer)) {
                continue;
            }
            // Mensagens internas: só quem enviou, quem recebeu ou quem é da equipe (não a empresa toda)
            if ($e->table_name === 'internal_messages' && ! $viewer->isSuperAdmin) {
                $row = $record ?: $old;
                $mine = in_array($viewer->id, [$row['sender_id'] ?? null, $row['recipient_id'] ?? null], true)
                    || (! empty($row['team_id']) && in_array($row['team_id'], $viewer->teamIds, true));
                if (! $mine) {
                    continue;
                }
            }
            $out[] = [
                'id' => (int) $e->id,
                'table' => $e->table_name,
                'eventType' => strtoupper((string) $e->event),
                'new' => $record,
                'old' => $old,
                'commit_timestamp' => Schema::isoDate($e->created_at),
            ];
        }

        return response()->json(['cursor' => $cursor, 'events' => $out]);
    }

    private function visible(string $table, array $record, Viewer $viewer): bool
    {
        $pk = Schema::pk($table);
        if (! isset($record[$pk])) {
            return false;
        }
        $q = DB::table($table)->where($pk, $record[$pk]);
        Access::scope($q, $table, 'select', $viewer);

        return $q->exists() || ($record['user_id'] ?? null) === $viewer->id;
    }
}
