<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\EvaluationService;
use Illuminate\Http\Request;

/** send-evaluation {ticketId}: envia a pesquisa de satisfação pelo canal do ticket. */
class SendEvaluation extends ServerFunction
{
    public function __construct(private readonly EvaluationService $evaluations) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $ticket = Store::system()->find('tickets', (string) ($request->input('ticketId') ?? $request->input('ticket_id')));
        if (! $ticket || ! $viewer->canAccessTenant($ticket['tenant_id'])) {
            $this->fail('Ticket não encontrado.', 404);
        }
        if (! $this->evaluations->settings($ticket['tenant_id'])) {
            return ['success' => true, 'sent' => false, 'message' => 'A pesquisa de satisfação está desativada em Configurações › Avaliações.'];
        }
        $this->evaluations->send($ticket);

        return ['success' => true, 'sent' => true];
    }
}
