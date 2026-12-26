<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Broadcast\BroadcastService;
use App\Jobs\RefreshContactAvatar;
use App\Services\AI\AiAgents;
use App\Services\AI\AiAssistant;
use App\Services\Finance\OwnerAssistant;
use App\Services\Flows\FlowRunner;
use App\Services\Privacy\PrivacyService;
use App\Services\Tickets\TicketDistributor;
use Illuminate\Database\QueryException;
use App\Services\Marketing\Origins;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Entrada de mensagens de todos os canais: evita duplicadas, cria ou atualiza o
 * contato, abre ou reaproveita o ticket, grava a mensagem (as telas atualizam em
 * tempo real) e dispara as respostas automáticas: fora do horário, menu e saudação.
 */
class InboundMessageService
{
    /** Status de ticket que continuam a mesma conversa. */
    private const OPEN_STATUSES = ['open', 'in_progress', 'pending'];

    /** Nome do contato que chegou só com o identificador oculto do WhatsApp e sem nome de perfil. */
    public const HIDDEN_NAME = 'WhatsApp (número oculto)';

    public function __construct(
        private readonly ChannelManager $channels,
        private readonly MenuRouter $menu,
        private readonly FlowRunner $flows,
        private readonly EvaluationService $evaluations,
        private readonly AiAssistant $assistant,
        private readonly AiAgents $agents,
        private readonly PrivacyService $privacy,
    ) {}

    /** @return array{ticket: ?array, message: ?array, duplicate: bool} */
    public function handle(InboundMessage $in): array
    {
        $channel = $in->channel;
        $db = Store::system();

        if ($this->alreadyProcessed($channel, $in->externalId)) {
            return ['ticket' => null, 'message' => null, 'duplicate' => true];
        }
        // Mensagem que o próprio OmniFlow enviou (eco do envio pela API)
        if ($in->fromMe && $db->exists('messages', ['external_message_id' => $in->externalId])) {
            return ['ticket' => null, 'message' => null, 'duplicate' => true];
        }

        // Comando do dono (#resumo, #saldo…) vindo do telefone de um administrador: responde e não abre atendimento
        if (! $in->fromMe && str_contains($in->text, '#') && app(OwnerAssistant::class)->handle($in)) {
            return ['ticket' => null, 'message' => null, 'duplicate' => false];
        }

        // Resposta a uma pesquisa de satisfação: registra a nota sem reabrir o ticket
        if (! $in->fromMe && $in->text !== '' && ($known = $this->findContact($in)) && $this->evaluations->capture($known, $in->text, $this->channels)) {
            return ['ticket' => null, 'message' => null, 'duplicate' => false];
        }

        [$ticket, $contact, $isNew] = DB::transaction(function () use ($in, $channel, $db) {
            $contact = $this->upsertContact($in);
            // Um atendimento aberto por contato e por canal: com vários WhatsApps, a conversa que chega
            // pelo número "Vendas" não se mistura com a do número "Suporte", e a resposta sai pelo mesmo
            // número. Atendimentos antigos sem canal gravado continuam sendo aproveitados.
            $open = ['tenant_id' => $channel['tenant_id'], 'contact_id' => $contact['id'], 'status' => self::OPEN_STATUSES];
            $ticket = $db->first('tickets', $open + ['channel_id' => $channel['id']], ['created_at' => 'desc'])
                ?? $db->first('tickets', $open + ['channel_id' => null], ['created_at' => 'desc']);
            // Carência pós-atendimento: cliente voltou logo depois do encerramento, reabre com quem atendeu
            if (! $ticket && ! $in->fromMe) {
                $ticket = $this->reopenInGrace($db, $channel, $contact);
            }

            $isNew = false;
            if ($ticket) {
                $patch = ['last_message' => self::preview($in)];
                // Cliente respondeu: o atendimento pausado volta para a fila de trabalho
                if (! $in->fromMe && ! empty($ticket['paused_at'])) {
                    $patch['paused_at'] = null;
                }
                if (empty($ticket['channel_id'])) {
                    $patch['channel_id'] = $channel['id'];
                }
                if (! empty($in->payload['referral']) && empty($ticket['ad_referral'])) {
                    $patch['ad_referral'] = $in->payload['referral'];
                }
                if (empty($ticket['origin']) && ($origin = Origins::fromPayload($in->payload))) {
                    $patch['origin'] = $origin;
                }
                $ticket = $db->update('tickets', $ticket['id'], $patch);
            } else {
                $isNew = true;
                $ticket = $db->insert('tickets', [
                    'tenant_id' => $channel['tenant_id'],
                    'contact_id' => $contact['id'],
                    'channel_id' => $channel['id'],
                    'channel' => $channel['type'],
                    'queue_id' => $channel['queue_id'] ?? null,
                    'status' => 'open',
                    'priority' => 'medium',
                    'last_message' => self::preview($in),
                ] + (! empty($in->payload['referral']) ? ['ad_referral' => $in->payload['referral']] : [])
                  + (($origin = Origins::forNewTicket($channel['tenant_id'], $contact['id'], $in->payload)) ? ['origin' => $origin] : []));
            }

            return [$ticket, $contact, $isNew];
        });
        Origins::rememberOnContact($contact['id'] ?? null, is_array($ticket['origin'] ?? null) ? $ticket['origin'] : null);

        $message = $db->insert('messages', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $contact['id'],
            'content' => $in->text !== '' ? $in->text : self::preview($in),
            'media_url' => $in->mediaUrl,
            'media_type' => $in->mediaType,
            'is_from_contact' => ! $in->fromMe,
            'status' => $in->fromMe ? 'sent' : 'received',
            'external_message_id' => $in->externalId,
            'external_channel' => $channel['type'],
        ] + ($in->payload ? ['payload' => $in->payload] : []));

        if (! empty($in->payload['flow_response'])) {
            // Resposta de WhatsApp Flow: fica também na lista de respostas do Flow (exportável)
            try {
                WabaFlows::recordResponse($channel, $contact, $ticket, $message, (string) $in->payload['flow_response']['token'], (array) $in->payload['flow_response']['answers']);
            } catch (Throwable $e) {
                Log::warning('Resposta de Flow não registrada', ['error' => $e->getMessage()]);
            }
        }

        if (! $in->fromMe) {
            // Resposta a uma campanha recente: entra no funil do disparo
            BroadcastService::replied((string) $contact['id']);
            // Foto de perfil pela API do canal (sem atrasar a resposta)
            try {
                RefreshContactAvatar::maybeQueue($channel, $contact);
            } catch (Throwable $e) {
                Log::info('Não foi possível agendar a foto de perfil', ['error' => $e->getMessage()]);
            }
            $this->autoReplies($channel, $ticket, $contact, $in, $isNew);
        }

        return ['ticket' => $ticket, 'message' => $message, 'duplicate' => false];
    }

    private function autoReplies(array $channel, array $ticket, array $contact, InboundMessage $in, bool $isNew): void
    {
        $reply = fn (string $text) => $this->channels->reply($ticket, $text);
        try {
            // "SAIR", "PARAR", "DESCADASTRAR": o contato sai da divulgação na hora, mesmo fora do
            // horário de atendimento (LGPD art. 18, IX; GDPR art. 21).
            if ($this->handleOptOut($channel, $contact, $in, $reply)) {
                return;
            }
            // "Respostas automáticas ligadas" desligado (Canais › Configurar › Comportamento): o canal
            // não responde nada sozinho. Antes a chave era salva e ignorada.
            if (self::autoRepliesOff($channel)) {
                return;
            }
            if (! BusinessHours::isOpen($channel) || BusinessHours::isHoliday($channel['tenant_id'] ?? null)) {
                // Fluxo com gatilho "fora do horário" (ou já em andamento) substitui o aviso padrão
                if (! empty($contact['bot_disabled']) || ! $this->flows->handle($channel, $ticket, $contact, $in->text, $isNew, $reply, ['off_hours' => true])) {
                    $reply(BusinessHours::offlineMessage($channel));
                }

                return;
            }
            // Robô desligado para este contato: nenhum robô responde, a conversa vai direto para a equipe
            if (! empty($contact['bot_disabled'])) {
                if ($isNew && app(TicketDistributor::class)->assign($ticket) === null) {
                    app(AttendanceMessages::class)->onTicketOpened($ticket);
                }

                return;
            }
            // Fluxo desenhado (Fluxos do robô) tem a vez; sem fluxo para a conversa, vale o menu do canal
            $handled = $this->flows->handle($channel, $ticket, $contact, $in->text, $isNew, $reply)
                ?? ($this->aiHandoff($ticket) ? null : $this->menu->handle($channel, $ticket, $contact, $in->text, $isNew, $reply));
            if (! $handled && empty($ticket['assigned_to']) && $in->text !== '') {
                $handled = $this->aiAgent($channel, $ticket, $contact, $in->text, $reply)
                    ?? $this->chatbot($channel, $ticket, $in->text, $reply);
            }
            if (! $handled && $isNew) {
                $greeting = trim((string) ($channel['chatbot_config']['greeting_message'] ?? ''));
                if ($greeting !== '') {
                    $reply(str_replace('{name}', (string) ($contact['name'] ?? ''), $greeting));
                }
                // Nenhum robô atendeu: a fila entrega a um atendente online; sem ninguém, avisa a posição na fila
                if (app(TicketDistributor::class)->assign($ticket) === null) {
                    // Posição na fila de espera (Canais › Configurar › Atendimento)
                    app(AttendanceMessages::class)->onTicketOpened($ticket);
                }
            } elseif (! $handled) {
                // Ninguém respondeu (sem robô que entenda e sem atendente): resposta padrão
                app(AttendanceMessages::class)->defaultReply($ticket, $in->text === '' && $in->mediaUrl !== null);
            }
        } catch (Throwable $e) {
            Log::warning('Resposta automática falhou', ['ticket_id' => $ticket['id'], 'error' => $e->getMessage()]);
        }
    }

    /** Reabre o último atendimento encerrado há menos que a carência da empresa (não vale para chat do site e grupos). */
    private function reopenInGrace(Store $db, array $channel, array $contact): ?array
    {
        $grace = (int) DB::table('tenants')->where('id', $channel['tenant_id'])->value('reopen_grace_minutes');
        $isGroup = str_contains((string) ($contact['phone'] ?? ''), '@g.us') || ! empty($contact['metadata']['is_group']);
        if ($grace <= 0 || ($channel['type'] ?? '') === 'webchat' || $isGroup) {
            return null;
        }
        $last = DB::table('tickets')
            ->where('tenant_id', $channel['tenant_id'])->where('contact_id', $contact['id'])->where('channel_id', $channel['id'])
            ->where('status', 'closed')
            ->where('closed_at', '>=', now()->utc()->subMinutes($grace)->format('Y-m-d H:i:s.u'))
            ->orderByDesc('closed_at')
            ->value('id');

        return $last ? $db->update('tickets', $last, ['status' => 'open', 'closed_at' => null, 'close_reason' => null]) : null;
    }

    public static function autoRepliesOff(array $channel): bool
    {
        $cfg = $channel['chatbot_config'] ?? null;

        return is_array($cfg) && ($cfg['is_active'] ?? true) === false;
    }

    /**
     * O contato escreveu uma palavra de descadastro? Registra a recusa, responde confirmando e
     * encerra o atendimento automático desta mensagem.
     */
    private function handleOptOut(array $channel, array $contact, InboundMessage $in, callable $reply): bool
    {
        $tenantId = (string) ($channel['tenant_id'] ?? '');
        if ($tenantId === '' || $in->text === '') {
            return false;
        }
        $settings = $this->privacy->settings($tenantId);
        if (empty($settings['optout_auto']) || ! $this->privacy->isOptOutMessage($in->text, $settings)) {
            return false;
        }
        $this->privacy->setMarketingOptOut($tenantId, (string) $contact['id'], true, [
            'source' => (string) ($channel['type'] ?? 'whatsapp'),
            'evidence' => mb_substr($in->text, 0, 200),
            'legal_basis' => 'consentimento',
        ]);
        if ($text = trim((string) ($settings['optout_reply'] ?? ''))) {
            $reply($text);
        }

        return true;
    }

    /**
     * Agente de IA (Chatbot › Agentes de IA) do canal ou escolhido no menu. Devolve null quando não
     * há agente para esta conversa (aí vale o robô de intenções antigo).
     */
    private function aiAgent(array $channel, array $ticket, array $contact, string $text, callable $reply): ?bool
    {
        $state = DB::table('conversation_metadata')->where('ticket_id', $ticket['id'])->orderByDesc('created_at')->value('conversation_state');
        if (in_array($state, ['waiting_agent', 'routed_to_queue', 'evaluation', 'closed', 'collecting'], true)) {
            return false;
        }
        $agent = AiAgents::pick($channel, $ticket);
        if (! $agent) {
            return DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->where('is_ai_active', false)->exists() ? false : null;
        }

        return $this->agents->handle($agent, $channel, $ticket, $contact, $text, $reply);
    }

    /** Um fluxo passou a conversa para um agente de IA: o menu do canal não intercepta a próxima mensagem. */
    private function aiHandoff(array $ticket): bool
    {
        return DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->where('is_ai_active', true)->whereNotNull('agent_id')->exists();
    }

    /** Robô de IA (Chatbot › Configurações): responde ou passa para um atendente. */
    private function chatbot(array $channel, array $ticket, string $text, callable $reply): bool
    {
        $result = $this->assistant->chatbot($channel['tenant_id'], $text, $channel['type'], $ticket['id']);
        if (! empty($result['shouldRespond']) && ! empty($result['response'])) {
            $reply((string) $result['response']);
        }
        if (! empty($result['transferToAgent']) && empty($result['reason'])) {
            $now = now()->utc()->format('Y-m-d H:i:s.u');
            $exists = DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->exists();
            $exists
                ? DB::table('ticket_ai_sessions')->where('ticket_id', $ticket['id'])->update(['is_ai_active' => false, 'reason' => 'transfer', 'updated_at' => $now])
                : DB::table('ticket_ai_sessions')->insert(['id' => Schema::newId(), 'ticket_id' => $ticket['id'], 'tenant_id' => $ticket['tenant_id'], 'is_ai_active' => false, 'reason' => 'transfer', 'created_at' => $now, 'updated_at' => $now]);
        }

        return ! empty($result['shouldRespond']) && ! empty($result['response']);
    }

    private function upsertContact(InboundMessage $in): array
    {
        $db = Store::system();
        $tenantId = $in->channel['tenant_id'];
        $key = $in->identityKey;
        $contact = $this->findContact($in);
        $identity = ($key !== null && $key !== 'email') ? [$key => $in->from] : [];
        $metadata = array_replace(
            is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [],
            $in->contactMetadata,
            $identity,
            ['source' => $in->channel['type'], 'last_channel_id' => $in->channel['id']],
        );
        $fallbackName = $in->contactName ?: ($in->phone ?: ($key === 'whatsapp_lid' ? self::HIDDEN_NAME : $in->from));

        if ($contact) {
            $patch = ['metadata' => $metadata];
            // Atualiza o nome só se ainda era o identificador (não sobrescreve nome editado)
            if ($in->contactName && ! $in->fromMe && in_array($contact['name'] ?? '', ['', $in->from, $in->phone], true)) {
                $patch['name'] = $in->contactName;
            }
            if ($in->avatarUrl && empty($contact['avatar_url'])) {
                $patch['avatar_url'] = $in->avatarUrl;
            }
            if ($in->email && empty($contact['email'])) {
                $patch['email'] = $in->email;
            }
            if ($in->phone && empty($contact['phone'])) {
                $patch['phone'] = $in->phone;
            }
            // Contato criado só com o identificador oculto (LID) ganha o número quando ele chega
            if ($key === null && empty($contact['phone']) && $in->from !== '') {
                $patch['phone'] = $in->from;
                if (($contact['name'] ?? '') === self::HIDDEN_NAME && ! $in->contactName) {
                    $patch['name'] = $in->from;
                }
            }

            return $db->update('contacts', $contact['id'], $patch) ?? $contact;
        }

        return $db->insert('contacts', [
            'tenant_id' => $tenantId,
            'name' => $in->fromMe ? ($in->phone ?: ($key === 'whatsapp_lid' ? self::HIDDEN_NAME : $in->from)) : $fallbackName,
            'phone' => $key === null ? $in->from : $in->phone,
            'email' => $key === 'email' ? $in->from : $in->email,
            'avatar_url' => $in->avatarUrl,
            'metadata' => $metadata + ['created_via' => $in->channel['type'].'_webhook'],
        ]);
    }

    private function findContact(InboundMessage $in): ?array
    {
        $db = Store::system();
        $tenantId = $in->channel['tenant_id'];

        if ($in->identityKey === null) {
            // Pelo telefone (igual ou equivalente: com máscara, sem o 55, com ou sem o nono dígito).
            // Se não achar, pelo identificador oculto do WhatsApp (LID), para juntar com o contato
            // criado quando o WhatsApp ainda não tinha informado o número.
            // Na API oficial, o mesmo vale para o BSUID (cliente que antes só mostrava o nome de usuário).
            $lid = $in->contactMetadata['whatsapp_lid'] ?? null;
            $bsuid = $in->contactMetadata['bsuid'] ?? null;

            return ContactMatcher::findByPhone($tenantId, $in->from)
                ?? ($lid ? $db->first('contacts', ['tenant_id' => $tenantId, 'metadata->>whatsapp_lid' => $lid]) : null)
                ?? ($bsuid ? $db->first('contacts', ['tenant_id' => $tenantId, 'metadata->>bsuid' => $bsuid]) : null);
        }

        return match (true) {
            $in->identityKey === 'email' => $db->first('contacts', ['tenant_id' => $tenantId, 'email' => $in->from]),
            default => $db->first('contacts', ['tenant_id' => $tenantId, 'metadata->>'.$in->identityKey => $in->from]),
        };
    }

    /** Atualiza o status das mensagens enviadas (entregue, lida, falhou). */
    public function applyStatuses(array $channel, array $statuses, array $errors = []): void
    {
        $rank = ['sending' => 0, 'sent' => 1, 'delivered' => 2, 'read' => 3];
        foreach ($statuses as $externalId => $status) {
            $rows = DB::table('messages')->where('external_message_id', (string) $externalId)->get(['id', 'status']);
            foreach ($rows as $row) {
                // Não volta status (um "entregue" atrasado não desfaz o "lida")
                if ($status !== 'failed' && ($rank[$row->status] ?? -1) >= ($rank[$status] ?? 0)) {
                    continue;
                }
                Store::system()->update('messages', $row->id, ['status' => $status] + (isset($errors[$externalId]) ? ['error_message' => $errors[$externalId]] : []));
            }
        }
        BroadcastService::receipts(array_map('strval', $statuses));
    }

    /**
     * Cobrança da Meta por mensagem (desde 01/10/2026 as respostas dentro da janela
     * de 24 h também são cobradas após 1.000 por número no mês). Fica em
     * payload.meta_pricing e em waba_message_costs (tela Custos do WhatsApp).
     */
    public function applyPricing(array $pricing, ?array $channel = null): void
    {
        foreach ($pricing as $externalId => $info) {
            // Conta a mensagem uma vez no painel de custos (inclui as enviadas por disparo)
            if ($channel !== null) {
                app(MetaCosts::class)->record($channel, (string) $externalId, (array) $info);
            }
            foreach (DB::table('messages')->where('external_message_id', (string) $externalId)->pluck('id') as $id) {
                Store::system()->mergeJson('messages', $id, 'payload', ['meta_pricing' => $info]);
            }
        }
    }

    /** Reação do cliente a uma mensagem: fica na própria mensagem (payload.contact_reaction). */
    public function applyReactions(array $reactions): void
    {
        foreach ($reactions as $externalId => $emoji) {
            foreach (DB::table('messages')->where('external_message_id', (string) $externalId)->pluck('id') as $id) {
                Store::system()->mergeJson('messages', $id, 'payload', ['contact_reaction' => $emoji !== '' ? $emoji : null]);
            }
        }
    }

    private function alreadyProcessed(array $channel, string $externalId): bool
    {
        try {
            DB::table('processed_messages')->insert([
                'id' => Schema::newId(),
                'tenant_id' => $channel['tenant_id'],
                'channel_id' => $channel['id'],
                'message_id' => $externalId,
                'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            ]);

            return false;
        } catch (QueryException $e) {
            // chave única (channel_id, message_id): já recebida
            if (in_array($e->errorInfo[1] ?? null, [1062], true) || str_contains($e->getMessage(), 'Duplicate')) {
                return true;
            }

            throw $e;
        }
    }

    public static function preview(InboundMessage $in): string
    {
        if ($in->text !== '') {
            return mb_substr($in->text, 0, 500);
        }

        return match ($in->mediaType) {
            'image' => '[Imagem]',
            'video' => '[Vídeo]',
            'audio' => '[Áudio]',
            'document' => '[Documento]',
            'sticker' => '[Figurinha]',
            'location' => '[Localização]',
            'contact' => '[Contato]',
            default => '[Mensagem]',
        };
    }
}
