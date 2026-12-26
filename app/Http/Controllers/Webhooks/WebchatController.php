<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Webhooks;

use App\Data\Store;
use App\Http\Controllers\Controller;
use App\Services\Channels\ChannelManager;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use App\Services\Privacy\PrivacyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * API pública do chat do site (public/webchat.js), em /api/webchat.
 *
 *  GET  ?sessionId&tenantId              mensagens da conversa do visitante
 *  GET  ?sessionId&tenantId&action=typing  atendente digitando
 *  POST {type: contact|message|typing|offline, sessionId, tenantId, ...}
 */
class WebchatController extends Controller
{
    private const OPEN = ['open', 'in_progress', 'pending'];

    public function show(Request $request): JsonResponse
    {
        $sessionId = (string) $request->query('sessionId', '');
        $tenantId = (string) $request->query('tenantId', '');
        if (! self::valid($sessionId, $tenantId)) {
            return self::cors(['messages' => []]);
        }

        if ($request->query('action') === 'typing') {
            $typing = DB::table('typing_indicators')->where('tenant_id', $tenantId)
                ->where('updated_at', '>=', now()->utc()->subSeconds(5)->format('Y-m-d H:i:s.u'))
                ->first(['user_id']);
            $name = $typing ? DB::table('profiles')->where('id', $typing->user_id)->value('full_name') : null;

            return self::cors(['typing' => (bool) $typing, 'agentName' => $name ?: 'Atendente']);
        }

        $ticket = $this->openTicket($tenantId, $sessionId);
        if (! $ticket) {
            return self::cors(['messages' => []]);
        }
        $rows = DB::table('messages')->where('ticket_id', $ticket->id)->where('is_private', false)->whereNull('deleted_at')
            ->orderBy('created_at')->limit(300)
            ->get(['id', 'content', 'is_from_contact', 'created_at', 'sender_id', 'media_url', 'media_type']);
        $names = DB::table('profiles')->whereIn('id', $rows->pluck('sender_id')->filter()->unique())->pluck('full_name', 'id');

        return self::cors(['messages' => $rows->map(fn ($m) => [
            'id' => $m->id,
            'content' => $m->content,
            'isVisitor' => (bool) $m->is_from_contact,
            'agentName' => $m->sender_id ? ($names[$m->sender_id] ?? 'Atendente') : 'Atendente',
            'time' => $m->created_at,
            'mediaUrl' => $m->media_url,
            'mediaType' => $m->media_type,
        ])->values()]);
    }

    public function store(Request $request, InboundMessageService $inbound): JsonResponse
    {
        // sendBeacon envia text/plain: lê o JSON do corpo
        $data = $request->all() ?: (json_decode($request->getContent(), true) ?: []);
        $type = (string) ($data['type'] ?? '');
        $sessionId = (string) ($data['sessionId'] ?? '');
        $tenantId = (string) ($data['tenantId'] ?? '');
        if (! self::valid($sessionId, $tenantId)) {
            return self::cors(['error' => 'sessionId e tenantId são obrigatórios'], 422);
        }
        if (! DB::table('tenants')->where('id', $tenantId)->exists()) {
            return self::cors(['error' => 'empresa não encontrada'], 404);
        }
        $channel = $this->channel($tenantId);
        $db = Store::system();
        $contact = $db->first('contacts', ['tenant_id' => $tenantId, 'metadata->>webchat_session_id' => $sessionId]);
        $name = trim((string) ($data['visitorName'] ?? '')) ?: null;
        $email = filter_var($data['visitorEmail'] ?? null, FILTER_VALIDATE_EMAIL) ?: null;
        $phone = preg_replace('/\D+/', '', (string) ($data['visitorPhone'] ?? '')) ?: null;
        $meta = ['webchat_session_id' => $sessionId, 'online' => $type !== 'offline', 'last_seen' => now()->toIso8601String()];
        if (! empty($data['customFields']) && is_array($data['customFields'])) {
            $meta['custom_fields'] = array_slice($data['customFields'], 0, 30);
        }

        if ($contact) {
            $patch = ['metadata' => array_replace((array) ($contact['metadata'] ?? []), $meta)];
            foreach (['name' => $name, 'email' => $email, 'phone' => $phone] as $k => $v) {
                if ($v) {
                    $patch[$k] = $v;
                }
            }
            $contact = $db->update('contacts', $contact['id'], $patch);
        } elseif ($type !== 'offline') {
            $contact = $db->insert('contacts', [
                'tenant_id' => $tenantId,
                'name' => $name ?: 'Visitante '.substr($sessionId, -6),
                'email' => $email,
                'phone' => $phone,
                'metadata' => $meta + ['source' => 'webchat', 'created_via' => 'webchat'],
            ]);
        }

        if ($type === 'contact') {
            $privacyService = app(PrivacyService::class);
            $privacy = $privacyService->settings($tenantId);
            // Só vira prova quando o widget mostrou o aviso e o visitante clicou em Iniciar
            if ($contact && filter_var($data['privacyNoticeShown'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
                $privacyService->recordConsent('atendimento', 'granted', [
                    'tenant_id' => $tenantId,
                    'contact_id' => $contact['id'],
                    'subject_label' => $email ?: $phone ?: $name,
                    'legal_basis' => 'consentimento',
                    'source' => 'webchat',
                    'evidence' => 'Visitante clicou em Iniciar no chat do site com o aviso de privacidade à vista.',
                    'policy_version' => $privacy['policy_version'],
                ]);
            }

            return self::cors([
                'success' => true,
                'contactId' => $contact['id'] ?? null,
                'channelConfig' => [
                    'welcomeMessage' => $channel['config']['welcome_message'] ?? null,
                    'offlineMessage' => $channel['config']['offline_message'] ?? null,
                    // Aviso de privacidade e link da política mostrados no widget
                    'privacyNotice' => $privacy['chat_notice_enabled'] ? ($privacy['chat_notice_text']
                        ?: 'Ao continuar, você concorda que seus dados sejam usados para este atendimento.') : null,
                    'privacyPolicyUrl' => $privacy['privacy_policy_url'],
                ],
            ]);
        }

        if ($type === 'message') {
            $content = mb_substr(trim((string) ($data['content'] ?? '')), 0, 4000);
            $mediaUrl = filter_var($data['mediaUrl'] ?? null, FILTER_VALIDATE_URL) ?: null;
            if ($content === '' && ! $mediaUrl) {
                return self::cors(['error' => 'mensagem vazia'], 422);
            }
            $result = $inbound->handle(new InboundMessage(
                channel: $channel,
                externalId: 'web_'.Str::uuid(),
                from: $sessionId,
                text: $content,
                contactName: $contact['name'] ?? $name,
                mediaUrl: $mediaUrl,
                mediaType: $mediaUrl ? ChannelManager::mediaKind($data['mediaType'] ?? null) : null,
                identityKey: 'webchat_session_id',
                payload: ($utm = self::utm($data['origin'] ?? null)) ? ['utm' => $utm] : [],
            ));

            // As respostas automáticas chegam na próxima consulta (GET), com ID único
            return self::cors(['success' => true, 'ticketId' => $result['ticket']['id'] ?? null, 'replies' => []]);
        }

        return self::cors(['success' => true, 'status' => $type ?: 'ok']);
    }

    /** Parâmetros de campanha da página onde o visitante abriu o chat (origem do atendimento). */
    private static function utm(mixed $origin): array
    {
        if (! is_array($origin)) {
            return [];
        }
        $keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid', 'page_url'];

        return array_filter(array_map(fn ($v) => is_scalar($v) ? mb_substr(trim((string) $v), 0, 500) : null, array_intersect_key($origin, array_flip($keys))));
    }

    public function options(): JsonResponse
    {
        return self::cors([], 204);
    }

    private function openTicket(string $tenantId, string $sessionId): ?object
    {
        $contactId = DB::table('contacts')->where('tenant_id', $tenantId)->where('metadata->webchat_session_id', $sessionId)->value('id');

        return $contactId ? DB::table('tickets')->where('contact_id', $contactId)->whereIn('status', self::OPEN)->orderByDesc('created_at')->first(['id']) : null;
    }

    /** Canal do chat do site da empresa (criado na primeira conversa). */
    private function channel(string $tenantId): array
    {
        $db = Store::system();

        return $db->first('channels', ['tenant_id' => $tenantId, 'type' => 'webchat'], ['created_at' => 'asc'])
            ?? $db->insert('channels', [
                'tenant_id' => $tenantId,
                'name' => 'Chat do site',
                'type' => 'webchat',
                'status' => 'active',
                'config' => ['welcome_message' => 'Olá! Como podemos ajudar?', 'offline_message' => 'No momento não temos atendentes disponíveis. Deixe sua mensagem!'],
            ]);
    }

    private static function valid(string $sessionId, string $tenantId): bool
    {
        return preg_match('/^[A-Za-z0-9_.:-]{6,120}$/', $sessionId) && preg_match('/^[0-9a-f-]{36}$/i', $tenantId);
    }

    private static function cors(array $body, int $status = 200): JsonResponse
    {
        return response()->json($status === 204 ? null : $body, $status, [
            'Access-Control-Allow-Origin' => '*',
            'Access-Control-Allow-Methods' => 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers' => 'Content-Type, apikey, Authorization',
            'Access-Control-Max-Age' => '86400',
        ]);
    }
}
