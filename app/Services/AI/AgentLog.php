<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;

/** Histórico de cada ação da IA (Agentes de IA › Histórico e painel da conversa). */
class AgentLog
{
    public static function write(array $agent, array $ticket, string $kind, string $summary, mixed $detail = null): void
    {
        DB::table('ai_agent_logs')->insert(['id' => Schema::newId(), 'tenant_id' => $agent['tenant_id'] ?? $ticket['tenant_id'] ?? null,
            'agent_id' => $agent['id'] ?? null, 'ticket_id' => $ticket['id'] ?? null, 'kind' => $kind, 'summary' => mb_substr($summary, 0, 500),
            'detail' => $detail === null ? null : json_encode($detail, JSON_UNESCAPED_UNICODE), 'created_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
    }
}
