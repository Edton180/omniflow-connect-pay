<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Flows\FlowRunner;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Botão Testar do editor de fluxos: flow-test {tenant_id, nodes, edges, messages[]}. Roda o desenho
 * atual (sem salvar) para um cliente de teste e devolve as respostas do robô. Nada é enviado.
 */
class FlowTest extends ServerFunction
{
    private const MAX_MESSAGES = 30;

    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenant_id', '');
        if (! DB::table('tenants')->where('id', $tenant)->exists() || ! $viewer->isAdminOf($tenant)) {
            $this->fail('Sem permissão para testar fluxos desta empresa.', 403);
        }
        $nodes = array_values(array_filter((array) $request->input('nodes', []), 'is_array'));
        $edges = array_values(array_filter((array) $request->input('edges', []), 'is_array'));
        $messages = array_map(fn ($m) => mb_substr(trim((string) $m), 0, 1000), array_slice(array_filter((array) $request->input('messages', []), 'is_scalar'), 0, self::MAX_MESSAGES));
        if (! $messages) {
            $this->fail('Escreva a primeira mensagem do cliente.');
        }
        if (count($nodes) > 300) {
            $this->fail('Fluxo grande demais para testar.');
        }
        try {
            return ['success' => true] + app(FlowRunner::class)->simulate($tenant, ['nodes' => $nodes, 'edges' => $edges], array_values($messages), $request->input('contact_name'));
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }
}
