<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Calls;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\ChannelException;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\WhatsappBob\WhatsappBobService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Chamadas de voz e vídeo do WhatsApp pelo navegador (canal API WhatsApp BOB).
 *
 * A BOB faz a ponte entre o WhatsApp e o navegador (WebRTC); o OmniFlow guarda as chamadas da
 * empresa (tabela calls, com tenant_id), decide qual atendente fica com cada uma e registra a
 * chamada no atendimento do contato. A tela recebe as mudanças pelo tempo real da tabela calls.
 *
 * Vários atendentes veem a mesma chamada tocando: quem clicar primeiro em Atender leva (a trava
 * é um UPDATE condicional no banco); os outros recebem 409.
 */
class CallService
{
    public const LIVE = ['ringing', 'connected'];

    private const FINAL = ['ended', 'missed', 'rejected', 'failed'];

    public function __construct(private readonly WhatsappBobService $bob) {}

    // ------------------------------------------------------------- eventos da BOB

    /** Eventos CallRinging, CallConnected, CallMedia e CallEnded do webhook da BOB. */
    public function onEvent(array $channel, string $event, array $data): void
    {
        $callId = (string) ($data['callId'] ?? $data['id'] ?? '');
        if ($callId === '') {
            return;
        }
        $call = $this->find($channel, $callId);
        if (! $call) {
            // CallEnded sem CallRinging antes: recusada automaticamente (rejectCall) ou evento perdido
            if (! in_array($event, ['CallRinging', 'CallConnected', 'CallEnded'], true)) {
                return;
            }
            $call = $this->create($channel, $data);
        }

        switch ($event) {
            case 'CallConnected':
                if ($call['status'] === 'ringing') {
                    $call = $this->update($call, ['status' => 'connected', 'answered_at' => self::time($data['answeredAt'] ?? null) ?? self::now()]);
                }
                break;
            case 'CallMedia':
                $patch = [];
                foreach (['muted' => 'muted', 'camera' => 'camera'] as $from => $to) {
                    if (array_key_exists($from, $data)) {
                        $patch[$to] = (bool) $data[$from];
                    }
                }
                if (! empty($data['isVideo'])) {
                    $patch['is_video'] = true;
                }
                if ($patch && ! in_array($call['status'], self::FINAL, true)) {
                    $this->update($call, $patch);
                }
                break;
            case 'CallEnded':
                $this->finish($channel, $call, $data);
                break;
        }
    }

    private function find(array $channel, string $callId): ?array
    {
        return Store::system()->first('calls', ['channel_id' => $channel['id'], 'external_call_id' => $callId]);
    }

    /** Registra a chamada (idempotente: o mesmo callId nunca vira duas linhas). */
    private function create(array $channel, array $data, ?string $userId = null): array
    {
        $phone = WhatsappBobService::digits((string) ($data['number'] ?? explode('@', (string) ($data['remoteJid'] ?? ''))[0]));
        [$contact, $ticket] = $this->contactAndTicket($channel, $phone);
        $fromMe = (bool) ($data['fromMe'] ?? false);
        $row = [
            'tenant_id' => $channel['tenant_id'],
            'channel_id' => $channel['id'],
            'external_call_id' => (string) ($data['callId'] ?? $data['id']),
            'contact_id' => $contact['id'] ?? null,
            'ticket_id' => $ticket['id'] ?? null,
            'user_id' => $userId,
            'direction' => $fromMe ? 'outbound' : 'inbound',
            'is_video' => (bool) ($data['isVideo'] ?? false),
            'status' => 'ringing',
            'phone' => $phone,
            'contact_name' => $contact['name'] ?? $phone,
            'started_at' => self::time($data['startedAt'] ?? null) ?? self::now(),
        ];
        try {
            return Store::system()->insert('calls', $row);
        } catch (\Illuminate\Database\QueryException $e) {
            // Dois eventos da mesma chamada ao mesmo tempo: fica a linha que chegou primeiro
            $existing = $this->find($channel, $row['external_call_id']);
            if ($existing) {
                return $existing;
            }
            throw $e;
        }
    }

    private function update(array $call, array $patch): array
    {
        return Store::system()->update('calls', $call['id'], $patch) ?? array_replace($call, $patch);
    }

    private function finish(array $channel, array $call, array $data): void
    {
        if (in_array($call['status'], self::FINAL, true)) {
            return;
        }
        $status = (string) ($data['status'] ?? 'ended');
        if (! in_array($status, self::FINAL, true)) {
            $status = 'ended';
        }
        $ended = self::time($data['endedAt'] ?? null) ?? self::now();
        $answered = $call['answered_at'] ?? self::time($data['answeredAt'] ?? null);
        $duration = (int) ($data['durationSec'] ?? 0);
        if (! $duration && $answered) {
            $duration = max(0, Carbon::parse($answered)->diffInSeconds(Carbon::parse($ended), true));
        }
        $call = $this->update($call, [
            'status' => $status,
            'reason' => mb_substr((string) ($data['reason'] ?? ''), 0, 64) ?: null,
            'answered_at' => $answered,
            'ended_at' => $ended,
            'duration_seconds' => (int) $duration,
            'transfer_to' => null,
        ]);
        $this->timeline($channel, $call);
    }

    // ------------------------------------------------------------- atendimento

    /** Contato pelo telefone (cria se for novo) e o atendimento aberto dele neste canal. */
    private function contactAndTicket(array $channel, string $phone): array
    {
        if ($phone === '') {
            return [null, null];
        }
        $db = Store::system();
        $contact = \App\Services\Channels\ContactMatcher::findByPhone($channel['tenant_id'], $phone);
        if (! $contact) {
            $contact = $db->insert('contacts', [
                'tenant_id' => $channel['tenant_id'],
                'name' => $phone,
                'phone' => $phone,
                'metadata' => ['source' => $channel['type'], 'last_channel_id' => $channel['id'], 'created_via' => 'whatsapp_call'],
            ]);
        }
        $open = ['tenant_id' => $channel['tenant_id'], 'contact_id' => $contact['id'], 'status' => ['open', 'in_progress', 'pending']];
        $ticket = $db->first('tickets', $open + ['channel_id' => $channel['id']], ['created_at' => 'desc'])
            ?? $db->first('tickets', $open + ['channel_id' => null], ['created_at' => 'desc']);

        return [$contact, $ticket];
    }

    /**
     * Registra a chamada encerrada na conversa do contato. Uma chamada perdida abre um
     * atendimento (alguém precisa retornar); as outras entram no atendimento aberto, se houver.
     */
    private function timeline(array $channel, array $call): void
    {
        if (empty($call['contact_id'])) {
            return;
        }
        $db = Store::system();
        try {
            $ticket = ! empty($call['ticket_id']) ? $db->find('tickets', $call['ticket_id']) : null;
            if (! $ticket || ! in_array($ticket['status'] ?? '', ['open', 'in_progress', 'pending'], true)) {
                [, $ticket] = $this->contactAndTicket($channel, (string) $call['phone']);
            }
            $text = self::summary($call);
            if (! $ticket) {
                // Perdida, ou recebida que caiu antes do áudio: abre atendimento para retornar
                if ($call['status'] !== 'missed' && ! ($call['status'] === 'failed' && $call['direction'] === 'inbound')) {
                    return;
                }
                $ticket = $db->insert('tickets', [
                    'tenant_id' => $channel['tenant_id'],
                    'contact_id' => $call['contact_id'],
                    'channel_id' => $channel['id'],
                    'channel' => $channel['type'],
                    'queue_id' => $channel['queue_id'] ?? null,
                    'status' => 'open',
                    'priority' => 'medium',
                    'last_message' => $text,
                ]);
            } else {
                $db->update('tickets', $ticket['id'], ['last_message' => $text]);
            }
            if ($db->exists('messages', ['external_message_id' => 'call:'.$call['external_call_id']])) {
                return;
            }
            $db->insert('messages', [
                'ticket_id' => $ticket['id'],
                'contact_id' => $call['contact_id'],
                'sender_id' => $call['direction'] === 'outbound' ? $call['user_id'] : null,
                'content' => $text,
                'is_from_contact' => $call['direction'] === 'inbound',
                'status' => $call['direction'] === 'inbound' ? 'received' : 'sent',
                'external_message_id' => 'call:'.$call['external_call_id'],
                'external_channel' => $channel['type'],
                'payload' => ['call' => [
                    'id' => $call['id'], 'status' => $call['status'], 'direction' => $call['direction'], 'is_video' => (bool) $call['is_video'],
                    'duration_seconds' => (int) $call['duration_seconds'], 'user_id' => $call['user_id'],
                ]],
            ]);
            if (empty($call['ticket_id'])) {
                $db->update('calls', $call['id'], ['ticket_id' => $ticket['id']]);
            }
        } catch (\Throwable $e) {
            Log::warning('Chamada não registrada na conversa', ['call' => $call['id'], 'error' => $e->getMessage()]);
        }
    }

    /** Texto da chamada na conversa: "📞 Chamada de voz recebida · 03:12 · Ana". */
    public static function summary(array $call): string
    {
        $kind = $call['is_video'] ? 'de vídeo' : 'de voz';
        $icon = $call['is_video'] ? '📹' : '📞';
        $text = match ($call['status']) {
            'missed' => "{$icon} Chamada {$kind} perdida",
            'rejected' => "{$icon} Chamada {$kind} recusada",
            'failed' => "{$icon} Chamada {$kind} não completada",
            default => $call['direction'] === 'outbound'
                ? ($call['answered_at'] ? "{$icon} Chamada {$kind} feita" : "{$icon} Chamada {$kind} sem resposta")
                : ($call['answered_at'] ? "{$icon} Chamada {$kind} recebida" : "{$icon} Chamada {$kind} atendida no celular"),
        };
        if ($call['status'] === 'failed' && ($call['reason'] ?? null) === 'browser_unreachable') {
            $text .= ' (o navegador não conectou ao áudio)';
        }
        if ((int) $call['duration_seconds'] > 0) {
            $s = (int) $call['duration_seconds'];
            $text .= ' · '.($s >= 3600 ? intdiv($s, 3600).':' : '').sprintf('%02d:%02d', intdiv($s % 3600, 60), $s % 60);
        }
        if (! empty($call['user_id'])) {
            $name = trim((string) DB::table('profiles')->where('id', $call['user_id'])->value('full_name'));
            if ($name !== '') {
                $text .= ' · '.$name;
            }
        }

        return $text;
    }

    // ------------------------------------------------------------- ações do atendente

    /** Chamada da empresa do atendente (404 se não for). */
    public function authorized(Viewer $viewer, string $id): array
    {
        $call = \Illuminate\Support\Str::isUuid($id) ? Store::system()->find('calls', $id) : null;
        abort_if(! $call || ! $viewer->canAccessTenant($call['tenant_id']), 404, 'Chamada não encontrada.');

        return $call;
    }

    private function channel(array $call): array
    {
        $channel = Store::system()->find('channels', $call['channel_id']);
        if (! $channel || $channel['type'] !== WhatsappBobService::TYPE) {
            throw new ChannelException('O canal desta chamada não existe mais.');
        }

        return $channel;
    }

    private function bob(array $channel, string $path, array $payload): array
    {
        $res = $this->bob->clientFor($channel)->request($this->bob->token($channel), 'post', $path, $payload);

        return (array) ($res['data'] ?? $res);
    }

    private static function agent(Viewer $viewer): string
    {
        $name = trim((string) DB::table('profiles')->where('id', $viewer->id)->value('full_name'));

        return mb_substr($name !== '' ? $name : 'Atendente', 0, 60);
    }

    /** Atende no navegador do atendente. Só o primeiro leva; os outros recebem 409. */
    public function answer(Viewer $viewer, array $call, string $sdp): array
    {
        if (! self::canReceive($this->channel($call), $viewer->id)) {
            abort(403, 'O administrador não incluiu você entre os atendentes que recebem chamadas deste canal.');
        }
        $won = DB::table('calls')->where('id', $call['id'])->where('status', 'ringing')->whereNull('user_id')
            ->update(['user_id' => $viewer->id, 'updated_at' => self::now()]);
        if ($won !== 1) {
            abort(409, 'Outro atendente já atendeu esta chamada.');
        }
        try {
            $res = $this->bob($this->channel($call), '/call/answer', ['callId' => $call['external_call_id'], 'sdp' => $sdp, 'agent' => self::agent($viewer)]);
        } catch (\Throwable $e) {
            DB::table('calls')->where('id', $call['id'])->where('user_id', $viewer->id)->where('status', 'ringing')->update(['user_id' => null]);
            throw $e;
        }
        $call = $this->update(Store::system()->find('calls', $call['id']) ?? $call, ['user_id' => $viewer->id, 'status' => 'connected', 'answered_at' => self::now()]);

        return ['call' => $call, 'sdp' => (string) ($res['sdp'] ?? '')];
    }

    /** Liga para um número pelo canal da BOB. */
    public function start(Viewer $viewer, array $channel, string $phone, bool $video, string $sdp): array
    {
        $phone = WhatsappBobService::digits($phone);
        if ($phone === '') {
            throw new ChannelException('Informe o número.');
        }
        $res = $this->bob($channel, '/call/start', ['number' => $phone, 'video' => $video, 'sdp' => $sdp, 'agent' => self::agent($viewer)]);
        $data = (array) ($res['call'] ?? []);
        $data['fromMe'] = true;
        $data['number'] = $data['number'] ?? $phone;
        $call = $this->find($channel, (string) ($data['callId'] ?? '')) ?? $this->create($channel, $data, $viewer->id);
        if (empty($call['user_id'])) {
            $call = $this->update($call, ['user_id' => $viewer->id]);
        }

        return ['call' => $call, 'sdp' => (string) ($res['sdp'] ?? '')];
    }

    /** Conexão de teste com a BOB (não liga para ninguém): mostra se o navegador alcança a porta das chamadas. */
    public function test(Viewer $viewer, array $channel, string $sdp): array
    {
        $res = $this->bob($channel, '/call/test', ['sdp' => $sdp, 'agent' => self::agent($viewer)]);

        return ['sdp' => (string) ($res['sdp'] ?? '')];
    }

    /** Pede para passar a chamada a outro atendente (ele aceita no navegador dele). */
    public function requestTransfer(Viewer $viewer, array $call, string $toUserId): array
    {
        $this->mustOwn($viewer, $call);
        abort_unless($call['status'] === 'connected', 409, 'Só dá para transferir uma chamada em andamento.');
        $member = DB::table('profiles')->where('id', $toUserId)->where('tenant_id', $call['tenant_id'])->exists()
            || DB::table('user_roles')->where('user_id', $toUserId)->where('tenant_id', $call['tenant_id'])->exists();
        abort_unless($member && $toUserId !== $call['user_id'], 422, 'Escolha outro atendente da empresa.');

        return $this->update($call, ['transfer_to' => $toUserId]);
    }

    /** O atendente indicado aceita a transferência: o áudio passa para o navegador dele. */
    public function acceptTransfer(Viewer $viewer, array $call, string $sdp): array
    {
        $pulling = $viewer->isAdminOf($call['tenant_id']) && $call['transfer_to'] === null;
        abort_unless($call['transfer_to'] === $viewer->id || $pulling, 403, 'Esta chamada não foi transferida para você.');
        abort_unless($call['status'] === 'connected', 409, 'A chamada não está mais em andamento.');
        $res = $this->bob($this->channel($call), '/call/transfer', ['callId' => $call['external_call_id'], 'sdp' => $sdp, 'agent' => self::agent($viewer)]);
        $call = $this->update($call, ['user_id' => $viewer->id, 'transfer_to' => null, 'muted' => false, 'camera' => false]);

        return ['call' => $call, 'sdp' => (string) ($res['sdp'] ?? '')];
    }

    public function reject(Viewer $viewer, array $call): array
    {
        abort_unless($call['status'] === 'ringing' && $call['direction'] === 'inbound', 409, 'A chamada não está mais tocando.');
        $this->bob($this->channel($call), '/call/reject', ['callId' => $call['external_call_id']]);

        return $call;
    }

    public function hangup(Viewer $viewer, array $call): array
    {
        if (! in_array($call['status'], self::LIVE, true)) {
            return $call;
        }
        if ($call['user_id'] !== null && $call['user_id'] !== $viewer->id && ! $viewer->isAdminOf($call['tenant_id'])) {
            abort(403, 'A chamada está com outro atendente.');
        }
        try {
            $this->bob($this->channel($call), '/call/hangup', ['callId' => $call['external_call_id']]);
        } catch (EvolutionGoException $e) {
            if ($e->status !== 404) {
                throw $e;
            }
            // A BOB já encerrou: fecha aqui também
            $this->finish($this->channel($call), $call, ['status' => 'ended', 'reason' => 'hangup']);
        }

        return Store::system()->find('calls', $call['id']) ?? $call;
    }

    public function mute(Viewer $viewer, array $call, bool $muted): array
    {
        $this->mustOwn($viewer, $call);
        $this->bob($this->channel($call), '/call/mute', ['callId' => $call['external_call_id'], 'muted' => $muted]);

        return $this->update($call, ['muted' => $muted]);
    }

    public function camera(Viewer $viewer, array $call, bool $on): array
    {
        $this->mustOwn($viewer, $call);
        $this->bob($this->channel($call), '/call/camera', ['callId' => $call['external_call_id'], 'on' => $on]);

        return $this->update($call, ['camera' => $on] + ($on ? ['is_video' => true] : []));
    }

    private function mustOwn(Viewer $viewer, array $call): void
    {
        abort_unless(in_array($call['status'], self::LIVE, true), 409, 'A chamada não está mais em andamento.');
        abort_unless($call['user_id'] === $viewer->id, 403, 'A chamada está com outro atendente.');
    }

    /** STUN e TURN (com senha temporária) para o navegador, pela BOB do canal. */
    public function iceServers(Viewer $viewer, array $channel): array
    {
        $res = $this->bob->clientFor($channel)->request($this->bob->token($channel), 'get', '/call/ice-servers', ['agent' => (string) $viewer->id]);

        return (array) (($res['data'] ?? $res)['iceServers'] ?? []);
    }

    /** Liga ou desliga as chamadas na instância da BOB do canal. */
    public function setEnabled(array $channel, bool $enabled): array
    {
        $client = $this->bob->clientFor($channel);
        $token = $this->bob->token($channel);
        // Os eventos de chamada (categoria CALL) passam a chegar no webhook do canal, sem reconectar
        if ($enabled && ! empty($channel['config']['instance_id'])) {
            $client->request($token, 'post', '/instance/'.$channel['config']['instance_id'].'/webhook', [
                'webhook' => $this->bob->webhookUrl($channel),
                'subscribe' => array_values(array_unique([...(array) config(WhatsappBobService::CONFIG.'.events'), 'CALL'])),
            ]);
        }
        $res = $client->request($token, 'post', '/call/settings', ['enabled' => $enabled]);
        $channel = $this->bob->mergeConfig($channel, ['calls_enabled' => $enabled]);

        return ['channel' => $channel, 'bob' => (array) ($res['data'] ?? $res)];
    }

    public function settings(array $channel): array
    {
        $res = $this->bob->clientFor($channel)->request($this->bob->token($channel), 'get', '/call/settings');

        return (array) ($res['data'] ?? $res);
    }

    // ------------------------------------------------------------- quem recebe chamadas

    /** Atendentes escolhidos pelo administrador para receber chamadas do canal. Vazio = todos. */
    public static function agents(array $channel): array
    {
        $ids = $channel['config']['calls_agents'] ?? [];

        return is_array($ids) ? array_values(array_filter($ids, 'is_string')) : [];
    }

    /** A chamada recebida toca para este atendente? */
    public static function canReceive(array $channel, ?string $userId): bool
    {
        $agents = self::agents($channel);

        return $agents === [] || ($userId !== null && in_array($userId, $agents, true));
    }

    /** Pessoas da empresa do canal (para o administrador escolher quem recebe chamadas). */
    public function members(array $channel): array
    {
        $tenant = $channel['tenant_id'];
        $ids = DB::table('profiles')->where('tenant_id', $tenant)->pluck('id')
            ->merge(DB::table('user_roles')->where('tenant_id', $tenant)->pluck('user_id'))->unique()->values()->all();
        if (! $ids) {
            return [];
        }

        return DB::table('profiles')->whereIn('id', $ids)->orderBy('full_name')->get(['id', 'full_name'])
            ->map(fn ($p) => ['id' => $p->id, 'full_name' => $p->full_name])->all();
    }

    /** Grava quem recebe chamadas. Só entram pessoas da empresa do canal; lista vazia = todos. */
    public function setAgents(array $channel, array $userIds): array
    {
        $valid = array_column($this->members($channel), 'id');
        $agents = array_values(array_unique(array_filter($userIds, fn ($id) => is_string($id) && in_array($id, $valid, true))));
        if ($userIds && ! $agents) {
            throw new ChannelException('Escolha atendentes desta empresa.');
        }

        return $this->bob->mergeConfig($channel, ['calls_agents' => $agents]);
    }

    // ------------------------------------------------------------- apoio

    private static function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s.u');
    }

    private static function time(mixed $unix): ?string
    {
        if (! is_numeric($unix) || (int) $unix <= 0) {
            return null;
        }

        return Carbon::createFromTimestampUTC((int) $unix)->format('Y-m-d H:i:s.u');
    }
}
