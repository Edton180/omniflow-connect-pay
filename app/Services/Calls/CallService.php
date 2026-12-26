<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Calls;

use App\Data\Store;
use App\Data\Viewer;
use App\Jobs\FetchCallRecording;
use App\Services\AI\Transcriber;
use App\Services\Channels\ChannelException;
use App\Services\Channels\ContactMatcher;
use App\Services\Channels\Drivers\WabaDriver;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\WhatsappBob\WhatsappBobService;
use App\Support\Audit;
use App\Support\MediaStorage;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Chamadas de voz e vídeo do WhatsApp pelo navegador: canal API WhatsApp BOB (voz e vídeo) e
 * WhatsApp oficial pela Calling API da Meta (voz, com gravação e transcrição da Meta).
 *
 * Na BOB, ela faz a ponte entre o WhatsApp e o navegador (WebRTC). Na API oficial, o navegador
 * fala direto com a Meta: a oferta de mídia chega pelo webhook e a resposta do navegador volta à
 * Meta pelo OmniFlow (e o contrário quando o atendente liga). O OmniFlow guarda as chamadas da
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

    /** Tipos de canal do WhatsApp oficial (Cloud API da Meta). */
    public const META_TYPES = ['waba', 'whatsapp'];

    /** Aviso que a Meta toca no início das ligações gravadas. */
    private const RECORDING_PURPOSE = 'Qualidade e registro do atendimento';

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
            if ($event === 'CallRinging') {
                app(CallMenus::class)->onRinging($channel, $call);
            }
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
        } catch (QueryException $e) {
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
        // A BOB gravou o áudio (gravação ligada no canal): baixa e transcreve fora do webhook
        if (! empty($data['recorded']) && ! self::isMeta($channel)) {
            FetchCallRecording::dispatch($call['id']);
        }
    }

    // ------------------------------------------------------------- atendimento

    /** Contato pelo telefone (cria se for novo) e o atendimento aberto dele neste canal. */
    private function contactAndTicket(array $channel, string $phone): array
    {
        if ($phone === '') {
            return [null, null];
        }
        $db = Store::system();
        $contact = ContactMatcher::findByPhone($channel['tenant_id'], $phone);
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
            CallMenus::afterMissed($call, $ticket);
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
        $call = Str::isUuid($id) ? Store::system()->find('calls', $id) : null;
        abort_if(! $call || ! $viewer->canAccessTenant($call['tenant_id']), 404, 'Chamada não encontrada.');

        return $call;
    }

    /**
     * Apaga chamadas encerradas do histórico, com as gravações: as de $ids ou, com $all, todas
     * (com $status, só as desse status). Só nas empresas que o usuário administra; tocando ou
     * atendidas ficam. Na BOB o registro também sai (melhor esforço). Devolve quantas apagou.
     */
    public function deleteHistory(Viewer $viewer, array $ids, bool $all, ?string $status = null): int
    {
        $q = DB::table('calls')->whereNotIn('status', ['ringing', 'connected']);
        if (! $viewer->isSuperAdmin) {
            $q->whereIn('tenant_id', $viewer->adminTenantIds);
        }
        if ($all) {
            if ($status) {
                $q->where('status', $status);
            }
        } else {
            $ids = array_values(array_filter($ids, fn ($id) => is_string($id) && Str::isUuid($id)));
            if (! $ids) {
                return 0;
            }
            $q->whereIn('id', $ids);
        }
        $rows = $q->get(['id', 'tenant_id', 'channel_id', 'external_call_id', 'recording_url']);
        if ($rows->isEmpty()) {
            return 0;
        }
        DB::table('calls')->whereIn('id', $rows->pluck('id')->all())->delete();
        foreach ($rows as $row) {
            try {
                if ($row->recording_url && ($path = MediaStorage::localPath($row->recording_url))) {
                    MediaStorage::disk()->delete($path);
                }
            } catch (\Throwable $e) {
                Log::info('Gravação não apagada ao limpar o histórico', ['call' => $row->id, 'error' => $e->getMessage()]);
            }
        }
        foreach ($rows->groupBy('channel_id') as $channelId => $list) {
            $channel = $channelId ? Store::system()->find('channels', (string) $channelId) : null;
            $callIds = $list->pluck('external_call_id')->filter()->values()->all();
            if (! $channel || $channel['type'] !== WhatsappBobService::TYPE || ! $callIds) {
                continue;
            }
            try {
                $this->bob->clientFor($channel)->request($this->bob->token($channel), 'delete', '/call/history', ['callIds' => $callIds]);
            } catch (\Throwable $e) {
                Log::info('Histórico de chamadas não apagado na BOB', ['channel' => $channelId, 'error' => $e->getMessage()]);
            }
        }
        foreach ($rows->groupBy('tenant_id') as $tenantId => $list) {
            Audit::log('calls.history_deleted', ['chamadas' => $list->count(), 'todas' => $all, 'status' => $status], 'calls', null, (string) $tenantId, $viewer->id);
        }

        return $rows->count();
    }

    private function channel(array $call): array
    {
        $channel = Store::system()->find('channels', $call['channel_id']);
        if (! $channel || ($channel['type'] !== WhatsappBobService::TYPE && ! self::isMeta($channel))) {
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
            $channel = $this->channel($call);
            $res = self::isMeta($channel)
                ? $this->meta()->callAction($channel, ['call_id' => $call['external_call_id'], 'action' => 'accept', 'session' => ['sdp_type' => 'answer', 'sdp' => $sdp]] + self::extras($channel))
                : $this->bob($channel, '/call/answer', ['callId' => $call['external_call_id'], 'sdp' => $sdp, 'agent' => self::agent($viewer)]);
            if (self::isMeta($channel)) {
                $res = []; // o navegador já tem a oferta da Meta: não há resposta para devolver
            }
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
        if (self::isMeta($channel)) {
            return $this->startMeta($viewer, $channel, $phone, $sdp);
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
        abort_if(($call['provider'] ?? null) === 'meta', 422, 'Na API oficial a ligação fica com quem atendeu: a Meta não deixa passar o áudio para outro navegador.');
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
        abort_if(($call['provider'] ?? null) === 'meta', 422, 'Na API oficial a ligação fica com quem atendeu.');
        $res = $this->bob($this->channel($call), '/call/transfer', ['callId' => $call['external_call_id'], 'sdp' => $sdp, 'agent' => self::agent($viewer)]);
        $call = $this->update($call, ['user_id' => $viewer->id, 'transfer_to' => null, 'muted' => false, 'camera' => false]);

        return ['call' => $call, 'sdp' => (string) ($res['sdp'] ?? '')];
    }

    public function reject(Viewer $viewer, array $call): array
    {
        abort_unless($call['status'] === 'ringing' && $call['direction'] === 'inbound', 409, 'A chamada não está mais tocando.');
        $channel = $this->channel($call);
        if (self::isMeta($channel)) {
            $this->meta()->callAction($channel, ['call_id' => $call['external_call_id'], 'action' => 'reject']);
            $this->finish($channel, $call, ['status' => 'rejected', 'reason' => 'rejected']);

            return Store::system()->find('calls', $call['id']) ?? $call;
        }
        $this->bob($channel, '/call/reject', ['callId' => $call['external_call_id']]);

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
        $channel = $this->channel($call);
        if (self::isMeta($channel)) {
            try {
                $this->meta()->callAction($channel, ['call_id' => $call['external_call_id'], 'action' => 'terminate']);
            } catch (ChannelException $e) {
                Log::info('Ligação já encerrada na Meta', ['call' => $call['id'], 'error' => $e->getMessage()]);
            }
            // O webhook de fim traz a duração certa; fecha aqui para o navegador soltar o microfone
            $this->finish($channel, $call, ['status' => 'ended', 'reason' => 'hangup']);

            return Store::system()->find('calls', $call['id']) ?? $call;
        }
        try {
            $this->bob($channel, '/call/hangup', ['callId' => $call['external_call_id']]);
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
        if (($call['provider'] ?? null) !== 'meta') { // na API oficial o navegador corta o próprio microfone
            $this->bob($this->channel($call), '/call/mute', ['callId' => $call['external_call_id'], 'muted' => $muted]);
        }

        return $this->update($call, ['muted' => $muted]);
    }

    public function camera(Viewer $viewer, array $call, bool $on): array
    {
        $this->mustOwn($viewer, $call);
        abort_if(($call['provider'] ?? null) === 'meta', 422, 'A API oficial do WhatsApp faz só ligações de voz.');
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
        if (self::isMeta($channel)) {
            // A Meta é ICE-lite com endereço público: basta o STUN para o navegador achar o próprio endereço
            return [['urls' => ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']]];
        }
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

    /** Gravação (na BOB) e transcrição (com a chave de IA da empresa) das ligações do canal. */
    public function setRecording(array $channel, ?bool $record, ?bool $transcribe): array
    {
        $patch = [];
        if ($record !== null) {
            $this->bob->clientFor($channel)->request($this->bob->token($channel), 'post', '/call/settings', ['record' => $record]);
            $patch['calls_record'] = $record;
        }
        if ($transcribe !== null) {
            $patch['calls_transcribe'] = $transcribe;
        }

        return $patch ? $this->bob->mergeConfig($channel, $patch) : $channel;
    }

    /**
     * Traz a gravação da BOB para o armazenamento do sistema, apaga a cópia da BOB e, com a
     * transcrição ligada, transcreve cada lado (contato e atendente).
     */
    public function fetchBobRecording(string $callId): void
    {
        $call = Store::system()->find('calls', $callId);
        if (! $call) {
            return;
        }
        $channel = $this->channel($call);
        $client = $this->bob->clientFor($channel);
        $token = $this->bob->token($channel);
        $path = '/call/recording/'.rawurlencode((string) $call['external_call_id']);
        $audio = null;
        if (empty($call['recording_url'])) {
            $audio = $client->download($token, $path);
            if ($audio === null) {
                return; // a BOB não tem (ou já apagou) a gravação
            }
            [, $url] = MediaStorage::put('ticket-media', (string) $channel['tenant_id'], $audio, 'audio/wav', 'ligacao-'.$call['external_call_id'].'.wav');
            $call = $this->update($call, ['recording_url' => $url]);
            try {
                $client->request($token, 'delete', $path);
            } catch (EvolutionGoException $e) {
                Log::info('Gravação não apagada na BOB', ['call' => $callId, 'error' => $e->getMessage()]);
            }
        }
        if (empty($channel['config']['calls_transcribe']) || ! empty($call['transcript']) || ! Transcriber::available((string) $channel['tenant_id'])) {
            return;
        }
        if ($audio === null) {
            $local = MediaStorage::localPath($call['recording_url']);
            $audio = $local ? MediaStorage::disk()->get($local) : null;
        }
        if ($audio) {
            $lines = app(Transcriber::class)->transcribeCall((string) $channel['tenant_id'], $audio);
            if ($lines) {
                $this->update($call, ['transcript' => $lines]);
            }
        }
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

    // ------------------------------------------------------------- WhatsApp oficial (Calling API)

    public static function isMeta(array $channel): bool
    {
        return in_array($channel['type'] ?? '', self::META_TYPES, true);
    }

    private function meta(): WabaDriver
    {
        return app(WabaDriver::class);
    }

    /** Gravação e transcrição pedidas à Meta, conforme o canal. */
    private static function extras(array $channel): array
    {
        $cfg = (array) ($channel['config'] ?? []);
        $on = ['status' => 'ENABLED', 'purpose' => self::RECORDING_PURPOSE, 'announcement_language' => 'pt_BR'];
        $out = [];
        if (! empty($cfg['calls_record'])) {
            $out['recording'] = $on;
            if (! empty($cfg['calls_transcribe'])) {
                $out['transcription'] = $on; // a transcrição sai da gravação
            }
        }

        return $out;
    }

    /** O atendente liga: a oferta do navegador vai para a Meta; a resposta chega pelo webhook. */
    private function startMeta(Viewer $viewer, array $channel, string $phone, string $sdp): array
    {
        $contact = ContactMatcher::findByPhone($channel['tenant_id'], $phone) ?? ['phone' => $phone];
        $res = $this->meta()->callAction($channel, $this->meta()->callTarget($contact) + ['action' => 'connect', 'session' => ['sdp_type' => 'offer', 'sdp' => $sdp]] + self::extras($channel));
        $id = (string) ($res['calls'][0]['id'] ?? '');
        if ($id === '') {
            throw new ChannelException('A Meta não devolveu o código da ligação.');
        }
        $call = $this->find($channel, $id) ?? $this->create($channel, ['callId' => $id, 'number' => $phone, 'fromMe' => true], $viewer->id);
        $call = $this->update($call, ['provider' => 'meta'] + (empty($call['user_id']) ? ['user_id' => $viewer->id] : []));

        return ['call' => $call, 'sdp' => (string) ($call['remote_sdp'] ?? '')];
    }

    /** Webhook "calls" da API oficial: conexão, fim, status, gravação e transcrição. */
    public function onMetaEvent(array $channel, array $value): void
    {
        foreach ((array) ($value['calls'] ?? []) as $c) {
            $id = (string) ($c['id'] ?? '');
            if ($id === '') {
                continue;
            }
            $call = $this->find($channel, $id);
            $event = (string) ($c['event'] ?? '');
            try {
                switch ($event) {
                    case 'connect':
                        $sdp = (string) ($c['session']['sdp'] ?? '');
                        if (! $call) {
                            $inbound = ($c['direction'] ?? '') !== 'BUSINESS_INITIATED';
                            $call = $this->create($channel, ['callId' => $id, 'number' => (string) ($inbound ? ($c['from'] ?? '') : ($c['to'] ?? '')), 'fromMe' => ! $inbound, 'startedAt' => $c['timestamp'] ?? null]);
                        }
                        $this->update($call, ['provider' => 'meta', 'remote_sdp' => $sdp ?: ($call['remote_sdp'] ?? null)]);
                        break;
                    case 'terminate':
                        if ($call) {
                            $answered = ! empty($c['start_time']) ? self::time($c['start_time']) : ($call['answered_at'] ?? null);
                            $status = ($c['status'] ?? '') === 'FAILED' ? 'failed' : ($answered ? 'ended' : ($call['direction'] === 'inbound' ? 'missed' : 'ended'));
                            $this->finish($channel, $call, ['status' => $status, 'reason' => ($c['errors'][0]['title'] ?? null) ?: strtolower((string) ($c['status'] ?? '')),
                                'answeredAt' => $c['start_time'] ?? null, 'endedAt' => $c['end_time'] ?? null, 'durationSec' => $c['duration'] ?? 0]);
                        }
                        break;
                    case 'call_recording_available':
                        if ($call && ! empty($c['call_recording']['audio']['id'])) {
                            $url = $this->meta()->fetchMedia($channel, (string) $c['call_recording']['audio']['id'], 'ligacao-'.$id.'.ogg');
                            if ($url) {
                                $this->update($call, ['recording_url' => $url]);
                            }
                        }
                        break;
                    case 'call_transcription_available':
                        if ($call && ! empty($c['call_transcript']['document']['id'])) {
                            $json = json_decode((string) $this->meta()->mediaContent($channel, (string) $c['call_transcript']['document']['id']), true);
                            $lines = is_array($json) ? self::transcriptLines($json) : [];
                            if ($lines) {
                                $this->update($call, ['transcript' => $lines]);
                            }
                        }
                        break;
                }
            } catch (\Throwable $e) {
                Log::warning('Evento de ligação da Meta não processado', ['call' => $id, 'event' => $event, 'error' => $e->getMessage()]);
            }
        }
        foreach ((array) ($value['statuses'] ?? []) as $st) {
            if (($st['type'] ?? '') !== 'call' || ! ($call = $this->find($channel, (string) ($st['id'] ?? '')))) {
                continue;
            }
            $status = (string) ($st['status'] ?? '');
            if ($status === 'ACCEPTED' && $call['status'] === 'ringing') {
                $this->update($call, ['status' => 'connected', 'answered_at' => self::time($st['timestamp'] ?? null) ?? self::now()]);
            } elseif ($status === 'REJECTED') {
                $this->finish($channel, $call, ['status' => 'rejected', 'reason' => 'rejected']);
            }
        }
    }

    /**
     * Trechos da transcrição da Meta: [{speaker, text, start}]. O formato tem os trechos em
     * "transcript" (lista, ou objeto com "segments"); cada um com quem falou e o texto.
     */
    public static function transcriptLines(array $doc): array
    {
        $t = $doc['transcript'] ?? $doc['segments'] ?? [];
        $segments = isset($t['segments']) && is_array($t['segments']) ? $t['segments'] : (is_array($t) ? $t : []);
        $out = [];
        foreach ($segments as $seg) {
            if (! is_array($seg)) {
                continue;
            }
            $text = trim((string) ($seg['text'] ?? $seg['content'] ?? $seg['transcript'] ?? ''));
            if ($text === '') {
                continue;
            }
            $who = strtolower((string) ($seg['speaker'] ?? $seg['participant'] ?? $seg['role'] ?? ''));
            $out[] = [
                'speaker' => str_contains($who, 'business') || str_contains($who, 'agent') ? 'agent' : (str_contains($who, 'user') || str_contains($who, 'consumer') || str_contains($who, 'customer') ? 'contact' : ($who ?: null)),
                'text' => mb_substr($text, 0, 4000),
                'start' => is_numeric($seg['start'] ?? $seg['start_time'] ?? null) ? (float) ($seg['start'] ?? $seg['start_time']) : null,
            ];
        }

        return array_slice($out, 0, 2000);
    }

    /** Pede ao contato permissão para receber ligação ("Podemos te ligar?"). */
    public function requestPermission(Viewer $viewer, array $channel, array $contact, ?string $ticketId): array
    {
        $text = 'Podemos te ligar pelo WhatsApp para continuar o seu atendimento?';
        $externalId = $this->meta()->sendCallPermissionRequest($channel, $contact, $text);
        if ($ticketId) {
            Store::system()->insert('messages', [
                'ticket_id' => $ticketId, 'contact_id' => $contact['id'], 'sender_id' => $viewer->id, 'content' => '📞 Pedido de permissão para ligar enviado',
                'is_from_contact' => false, 'status' => 'sent', 'external_message_id' => $externalId, 'external_channel' => $channel['type'],
            ]);
        }

        return ['sent' => true];
    }

    /** Situação da permissão do contato: pode ligar? pode pedir de novo? */
    public function permission(array $channel, array $contact): array
    {
        $res = $this->meta()->callPermission($channel, $contact);
        $actions = [];
        foreach ((array) ($res['actions'] ?? []) as $a) {
            $actions[(string) ($a['action_name'] ?? '')] = (bool) ($a['can_perform_action'] ?? false);
        }
        $perm = (array) ($res['permission'] ?? []);

        return [
            'status' => (string) ($perm['status'] ?? 'no_permission'),
            'expires_at' => $perm['expiration_time'] ?? null,
            'can_call' => $actions['start_call'] ?? (($perm['status'] ?? '') === 'granted'),
            'can_request' => $actions['send_call_permission_request'] ?? true,
        ];
    }

    /** Configuração das ligações no canal oficial: liga na Meta e guarda as opções no canal. */
    public function saveMetaSettings(array $channel, array $data): array
    {
        $channel = Store::system()->find('channels', $channel['id']) ?? $channel; // outra aba pode ter salvo antes
        $cfg = (array) ($channel['config'] ?? []);
        $next = array_replace($cfg, array_intersect_key($data, array_flip(['calls_enabled', 'calls_record', 'calls_transcribe', 'calls_hide_icon', 'calls_hours'])));
        $calling = [
            'status' => ! empty($next['calls_enabled']) ? 'ENABLED' : 'DISABLED',
            'call_icon_visibility' => ! empty($next['calls_hide_icon']) ? 'DISABLE_ALL' : 'DEFAULT',
            'callback_permission_status' => 'ENABLED',
        ];
        if (! empty($next['calls_enabled'])) {
            $calling['call_hours'] = self::metaHours($channel, ! empty($next['calls_hours']));
        }
        $this->meta()->saveCallSettings($channel, $calling);
        $row = Store::system()->update('channels', $channel['id'], ['config' => $next]) ?? array_replace($channel, ['config' => $next]);

        return $row;
    }

    /** Horário de atendimento do canal no formato da Meta (fora dele a ligação não completa). */
    public static function metaHours(array $channel, bool $on): array
    {
        $bh = $channel['business_hours'] ?? ($channel['chatbot_config']['business_hours'] ?? null);
        if (! $on || ! is_array($bh) || empty($bh['enabled'])) {
            return ['status' => 'DISABLED'];
        }
        $week = [];
        foreach (['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as $day) {
            $d = $bh[$day] ?? null;
            if (is_array($d) && ! empty($d['enabled'])) {
                $week[] = ['day_of_week' => strtoupper($day), 'open_time' => str_replace(':', '', substr((string) ($d['start'] ?? '00:00'), 0, 5)),
                    'close_time' => str_replace(':', '', substr((string) ($d['end'] ?? '23:59'), 0, 5))];
            }
        }

        return $week ? ['status' => 'ENABLED', 'timezone_id' => (string) ($bh['timezone'] ?? config('app.business_timezone', 'America/Sao_Paulo')), 'weekly_operating_hours' => $week] : ['status' => 'DISABLED'];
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
