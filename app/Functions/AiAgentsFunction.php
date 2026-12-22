<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\AI\AgentSkills;
use App\Services\AI\AiAgents;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

/**
 * Agentes de IA.
 *  ai-agents  {action: list|save|delete|test, tenant_id, id?, agent?, messages?}
 */
class AiAgentsFunction extends ServerFunction
{
    public function __construct(private readonly AiAgents $agents) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        return $this->agents($request, $viewer);
    }

    private function agents(Request $request, Viewer $viewer): array
    {
        $tenant = (string) $request->input('tenant_id', '');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Empresa não encontrada.', 404);
        }
        $action = (string) $request->input('action', 'list');
        if ($action !== 'list') {
            $this->requireAdmin($viewer, $tenant);
        }

        try {
            return match ($action) {
                'list' => [
                    'success' => true,
                    'agents' => $viewer->isSuperAdmin || $viewer->isAdminOf($tenant) ? AiAgents::list($tenant) : array_map(self::hideSecrets(...), AiAgents::list($tenant)),
                    'own_keys' => DB::table('ai_configs')->where('tenant_id', $tenant)->where('is_active', true)->pluck('provider')->all(),
                ],
                'save' => ['success' => true, 'agent' => AiAgents::save($tenant, $request->input('id') ?: null, (array) $request->input('agent', []))],
                'delete' => (function () use ($tenant, $request) {
                    AiAgents::delete($tenant, (string) $request->input('id'));

                    return ['success' => true];
                })(),
                'test' => $this->test($tenant, $request),
                default => $this->fail('Ação inválida.'),
            };
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Quem não é administrador não vê chaves das APIs nem o token do servidor MCP. */
    private static function hideSecrets(array $agent): array
    {
        $agent['skills'] = array_map(function ($s) {
            unset($s['token']);
            if (isset($s['apis'])) {
                $s['apis'] = array_map(fn ($a) => array_diff_key($a, ['header_value' => 1]), $s['apis']);
            }

            return $s;
        }, $agent['skills']);

        return $agent;
    }

    /** Conversa de teste com o agente (nada é enviado ao cliente). */
    private function test(string $tenant, Request $request): array
    {
        $data = (array) $request->input('agent', []);
        $agent = ($id = $request->input('id')) ? AiAgents::find((string) $id) : null;
        if ($agent && $agent['tenant_id'] !== $tenant) {
            $this->fail('Agente não encontrado.', 404);
        }
        if (array_key_exists('skills', $data)) {
            $data['skills'] = AgentSkills::clean($tenant, $data['skills']);
        }
        if (array_key_exists('team_ids', $data)) {
            $data['team_ids'] = array_values(array_filter(array_map('strval', (array) $data['team_ids']),
                fn ($t) => DB::table('ai_agents')->where('id', $t)->where('tenant_id', $tenant)->exists()));
        }
        $agent = array_merge(['name' => 'Assistente', 'instructions' => null, 'model' => null, 'use_knowledge' => true, 'temperature' => 0.4,
            'handoff_keywords' => AiAgents::DEFAULT_KEYWORDS, 'tenant_id' => $tenant, 'role' => 'agent', 'team_ids' => [], 'skills' => []], $agent ?? [],
            array_intersect_key($data, array_flip(['name', 'instructions', 'model', 'use_knowledge', 'temperature', 'handoff_keywords', 'description',
                'role', 'team_ids', 'skills', 'tone', 'reply_length', 'split_messages', 'silent', 'follow_up', 'knowledge_categories'])));
        $history = [];
        foreach (array_slice((array) $request->input('messages', []), -20) as $m) {
            $text = trim((string) ($m['text'] ?? ''));
            if ($text !== '') {
                $history[] = ['role' => ($m['role'] ?? '') === 'cliente' ? 'cliente' : 'agente', 'text' => mb_substr($text, 0, 1500)];
            }
        }
        $last = collect($history)->last();
        if (! $last || $last['role'] !== 'cliente') {
            $this->fail('Escreva uma mensagem como cliente.');
        }
        if (AiAgents::wantsHuman($last['text'], (string) $agent['handoff_keywords'])) {
            return ['success' => true, 'reply' => null, 'handoff' => true, 'reason' => 'Palavra de atendimento humano'];
        }
        // Teste: mostra as ações que a IA pediria, sem rodar nenhuma
        try {
            $routedTo = null;
            if ($agent['role'] === 'supervisor') {
                $routed = $this->agents->route($agent, $history);
                if (! $routed['agent']) {
                    return ['success' => true, 'reply' => $routed['reply'], 'handoff' => false, 'actions' => [], 'routed_to' => null];
                }
                $agent = $routed['agent'];
                $routedTo = $agent['name'];
            }
            $res = $this->agents->answer($agent, $tenant, ['name' => 'Cliente Teste'], $history);
        } catch (RuntimeException $e) {
            $this->fail($e->getMessage());
        }

        return ['success' => true, 'routed_to' => $routedTo, 'parts' => AiAgents::split($res['reply'], ! empty($agent['split_messages']))] + $res;
    }
}
