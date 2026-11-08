<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\AI\AiAgents;
use App\Services\AI\AiProviders;
use App\Support\SystemSecrets;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

/**
 * Agentes de IA e chaves de IA do sistema.
 *  ai-agents  {action: list|save|delete|test, tenant_id, id?, agent?, messages?}
 *  ai-shared  {action: status|save}  (super admin) chaves do sistema, limite mensal e uso por empresa
 */
class AiAgentsFunction extends ServerFunction
{
    public function __construct(private readonly AiAgents $agents) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        return $request->route('name') === 'ai-shared' ? $this->shared($request, $viewer) : $this->agents($request, $viewer);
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
                    'agents' => AiAgents::list($tenant),
                    'own_keys' => DB::table('ai_configs')->where('tenant_id', $tenant)->where('is_active', true)->pluck('provider')->all(),
                    'shared' => [
                        'enabled' => AiProviders::sharedEnabled() && (bool) AiProviders::sharedKeys(),
                        'limit' => AiProviders::sharedLimit($tenant),
                        'used' => AiProviders::sharedUsage($tenant),
                    ],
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

    /** Conversa de teste com o agente (nada é enviado ao cliente). */
    private function test(string $tenant, Request $request): array
    {
        $data = (array) $request->input('agent', []);
        $agent = ($id = $request->input('id')) ? AiAgents::find((string) $id) : null;
        if ($agent && $agent['tenant_id'] !== $tenant) {
            $this->fail('Agente não encontrado.', 404);
        }
        $agent = array_merge(['name' => 'Assistente', 'instructions' => null, 'model' => null, 'use_knowledge' => true, 'temperature' => 0.4,
            'handoff_keywords' => AiAgents::DEFAULT_KEYWORDS], $agent ?? [], array_intersect_key($data, array_flip(['name', 'instructions', 'model', 'use_knowledge', 'temperature', 'handoff_keywords'])));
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
        try {
            $res = $this->agents->answer($agent, $tenant, ['name' => 'Cliente Teste'], $history);
        } catch (RuntimeException $e) {
            $this->fail($e->getMessage());
        }

        return ['success' => true] + $res;
    }

    private function shared(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        if ($request->input('action') === 'save') {
            $keys = AiProviders::sharedKeys();
            foreach ((array) $request->input('keys', []) as $provider => $key) {
                if (! in_array($provider, AiProviders::PROVIDERS, true)) {
                    continue;
                }
                $key = trim((string) $key);
                if ($key === '-') {
                    unset($keys[$provider]);
                } elseif ($key !== '') {
                    $keys[$provider] = $key;
                }
            }
            SystemSecrets::set('global_ai_keys', json_encode($keys), $viewer->id);
            $limits = [];
            foreach ((array) $request->input('tenant_limits', []) as $tenant => $limit) {
                if ($limit !== null && $limit !== '' && DB::table('tenants')->where('id', $tenant)->exists()) {
                    $limits[$tenant] = max(0, (int) $limit);
                }
            }
            SystemSecrets::set('global_ai_shared', json_encode([
                'enabled' => (bool) $request->input('enabled', false),
                'monthlyLimit' => max(0, (int) $request->input('monthly_limit', 0)),
                'tenantLimits' => $limits,
            ]), $viewer->id);
        }
        $cfg = AiProviders::sharedConfig();
        $usage = DB::table('ai_usage_logs')->where('shared_key', true)->where('success', true)
            ->where('created_at', '>=', now()->utc()->startOfMonth())->whereNotNull('tenant_id')
            ->selectRaw('tenant_id, COUNT(*) total')->groupBy('tenant_id')->pluck('total', 'tenant_id');
        $tenants = DB::table('tenants')->orderBy('name')->get(['id', 'name'])->map(fn ($t) => [
            'id' => $t->id, 'name' => $t->name, 'used' => (int) ($usage[$t->id] ?? 0),
            'limit' => $cfg['tenantLimits'][$t->id] ?? null, 'own_keys' => DB::table('ai_configs')->where('tenant_id', $t->id)->where('is_active', true)->count(),
        ])->all();

        return [
            'success' => true,
            'enabled' => (bool) $cfg['enabled'],
            'monthly_limit' => (int) $cfg['monthlyLimit'],
            'keys' => collect(AiProviders::sharedKeys())->map(fn ($k) => '••••'.mb_substr($k, -4))->all(),
            'tenants' => $tenants,
        ];
    }
}
