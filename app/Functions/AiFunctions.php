<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\AI\AiAssistant;
use App\Services\AI\AiProviders;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * IA para as telas:
 *  test-ai-provider {provider, api_key} | {model}  testa a chave ou o modelo
 *  ai-suggestions   {messages, action, ticketId?}  sugerir, melhorar, resumir, traduzir
 *  ai-chatbot       {message, ticketId?, channel?} testa o robô de atendimento
 */
class AiFunctions extends ServerFunction
{
    public function __construct(private readonly AiProviders $ai, private readonly AiAssistant $assistant) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        return match ($request->route('name')) {
            'test-ai-provider' => $this->test($request, $viewer),
            'ai-chatbot' => $this->chatbot($request, $viewer),
            'ai-stats' => $this->stats($viewer),
            default => $this->suggest($request, $viewer),
        };
    }

    private function tenant(Request $request, Viewer $viewer): string
    {
        $ticket = ($id = $request->input('ticketId') ?? $request->input('ticket_id')) ? Store::system()->find('tickets', $id) : null;
        $tenant = $ticket['tenant_id'] ?? $request->input('tenantId') ?? $viewer->primaryTenantId();
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Usuário sem empresa vinculada.');
        }

        return $tenant;
    }

    private function test(Request $request, Viewer $viewer): array
    {
        $prompt = (string) ($request->input('message') ?: 'Olá, este é um teste de conectividade. Responda apenas: OK.');
        if ($request->filled('provider') && $request->filled('api_key')) {
            $provider = (string) $request->input('provider');
            if (! in_array($provider, AiProviders::PROVIDERS, true)) {
                return ['success' => false, 'message' => 'Provedor não suportado'];
            }
            $model = AiProviders::parseModel($request->input('model'))[1];
            $key = (string) $request->input('api_key');
        } elseif ($request->filled('model')) {
            [$provider, $model] = AiProviders::parseModel($request->input('model'));
            if (! $provider) {
                return ['success' => false, 'message' => 'Modelo inválido'];
            }
            $tenant = $this->tenant($request, $viewer);
            $key = AiProviders::key(DB::table('ai_configs')->where('tenant_id', $tenant)->where('provider', $provider)->where('is_active', true)->value('api_key_encrypted'));
            if (! $key) {
                return ['success' => false, 'message' => "Cadastre a chave de API de {$provider} em Chatbot › Provedores de IA"];
            }
        } else {
            return ['success' => false, 'message' => 'Informe o provedor e a chave, ou o modelo'];
        }

        $started = microtime(true);
        try {
            $reply = $this->ai->call($provider, $key, $model, 'Você é um assistente de teste.', $prompt, 50, 0.2, 20);
        } catch (RuntimeException $e) {
            return ['success' => false, 'message' => $e->getMessage()];
        }

        return [
            'success' => true,
            'message' => "Conexão com {$provider} estabelecida com sucesso!",
            'provider' => $provider,
            'model' => $model ?: AiProviders::DEFAULT_MODELS[$provider],
            'response' => mb_substr($reply, 0, 200),
            'responseTime' => (int) round((microtime(true) - $started) * 1000),
        ];
    }

    private function suggest(Request $request, Viewer $viewer): array
    {
        $messages = array_values(array_filter((array) $request->input('messages', []), 'is_array'));
        if (! $messages) {
            $this->fail('Não há mensagens na conversa para analisar.');
        }
        try {
            return $this->assistant->assist($this->tenant($request, $viewer), (string) $request->input('action', 'suggest'), $messages, $request->input('targetLanguage'));
        } catch (RuntimeException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function chatbot(Request $request, Viewer $viewer): array
    {
        $message = trim((string) $request->input('message'));
        if ($message === '') {
            $this->fail('Escreva uma mensagem.');
        }

        return ['success' => true] + $this->assistant->chatbot($this->tenant($request, $viewer), $message, $request->input('channel'), $request->input('ticketId'));
    }

    /** Uso da IA nos últimos 30 dias (Super Admin › IA global). */
    private function stats(Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $q = \Illuminate\Support\Facades\DB::table('ai_usage_logs')->where('created_at', '>=', now()->utc()->subDays(30));
        $row = (clone $q)->selectRaw('COUNT(*) total, SUM(success) ok, AVG(CASE WHEN success = 1 THEN duration_ms END) avg_ms')->first();
        $byProvider = (clone $q)->selectRaw('provider, COUNT(*) total, SUM(success) ok')->groupBy('provider')->orderByDesc('total')->get();

        return [
            'success' => true,
            'total' => (int) ($row->total ?? 0),
            'successful' => (int) ($row->ok ?? 0),
            'failed' => (int) ($row->total ?? 0) - (int) ($row->ok ?? 0),
            'avg_response_ms' => (int) round((float) ($row->avg_ms ?? 0)),
            'by_provider' => $byProvider,
        ];
    }
}
