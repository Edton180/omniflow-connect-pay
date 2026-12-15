<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\AI\SetupAssistant;
use Illuminate\Http\Request;
use InvalidArgumentException;
use RuntimeException;

/**
 * Assistente de configuração por IA (só administradores da empresa).
 *  ai-setup  {action: plan, tenant_id, message, history?}   → resposta + plano (nada é aplicado)
 *            {action: apply, tenant_id, actions, request?}  → aplica o plano conferido
 */
class AiSetupFunction extends ServerFunction
{
    public function __construct(private readonly SetupAssistant $assistant) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenant_id', '');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Empresa não encontrada.', 404);
        }
        $this->requireAdmin($viewer, $tenant);

        try {
            return match ((string) $request->input('action', 'plan')) {
                'plan' => ['success' => true] + $this->assistant->plan($tenant, $viewer, mb_substr((string) $request->input('message', ''), 0, 4000),
                    array_values(array_filter((array) $request->input('history', []), 'is_array'))),
                'apply' => ['success' => true, 'results' => $this->assistant->apply($tenant, $viewer, array_values(array_filter((array) $request->input('actions', []), 'is_array')),
                    mb_substr((string) $request->input('request', ''), 0, 2000))],
                default => $this->fail('Ação inválida.'),
            };
        } catch (FunctionException $e) {
            throw $e;
        } catch (InvalidArgumentException|RuntimeException $e) {
            $this->fail($e->getMessage());
        }
    }
}
