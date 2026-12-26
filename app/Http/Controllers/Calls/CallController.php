<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Calls;

use App\Data\Store;
use App\Data\Viewer;
use App\Http\Controllers\Channels\EvolutionGoController;
use App\Http\Controllers\Controller;
use App\Services\AI\Transcriber;
use App\Services\Calls\CallMenus;
use App\Services\Calls\CallService;
use App\Services\Channels\ChannelException;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\WhatsappBob\WhatsappBobService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Softphone: chamadas de voz e vídeo do WhatsApp pelo navegador (canais da API WhatsApp BOB) e
 * ligações de voz pelo WhatsApp oficial (Calling API da Meta). Prefixo: /api/calls.
 * BOB: o navegador manda a oferta WebRTC (SDP) e recebe a resposta. Meta: na ligação recebida o
 * navegador busca a oferta da Meta (offer) e manda a resposta (answer); na feita, a resposta da
 * Meta chega pelo tempo real da tabela calls (remote_sdp).
 */
class CallController extends Controller
{
    public function __construct(private readonly CallService $calls) {}

    /** Canais da empresa com chamadas: GET /api/calls/channels */
    public function channels(): JsonResponse
    {
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);
        $rows = Store::as($viewer)->all('channels', ['type' => [WhatsappBobService::TYPE, ...CallService::META_TYPES]], ['name' => 'asc']);
        $out = [];
        foreach ($rows as $ch) {
            $out[] = ['id' => $ch['id'], 'name' => $ch['name'], 'tenant_id' => $ch['tenant_id'], 'status' => $ch['status'] ?? null,
                'provider' => CallService::isMeta($ch) ? 'meta' : 'bob',
                'calls_enabled' => (bool) ($ch['config']['calls_enabled'] ?? false),
                // O administrador pode escolher quais atendentes recebem as chamadas do canal
                'can_receive' => CallService::canReceive($ch, $viewer->id)];
        }

        return response()->json(['channels' => $out]);
    }

    /**
     * Apaga chamadas do histórico (e as gravações). Só administradores.
     * DELETE /api/calls/history {ids: [...]} (uma ou várias) ou {all: true, status?} (todas).
     */
    public function deleteHistory(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['array', 'max:1000', 'required_without:all'], 'ids.*' => ['string'],
            'all' => ['boolean'], 'status' => ['nullable', 'string', 'in:missed,failed,ended,rejected'],
        ]);
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);
        abort_unless($viewer->isSuperAdmin || $viewer->adminTenantIds, 403, 'Apenas administradores apagam o histórico de chamadas.');
        $all = (bool) ($data['all'] ?? false);

        return response()->json(['deleted' => $this->calls->deleteHistory($viewer, $all ? [] : (array) ($data['ids'] ?? []), $all, $data['status'] ?? null)]);
    }

    /** GET /api/calls/ice-servers?channel_id= */
    public function iceServers(Request $request): JsonResponse
    {
        return $this->run(fn (Viewer $v) => ['iceServers' => $this->calls->iceServers($v, $this->channel($v, (string) $request->query('channel_id')))]);
    }

    /** POST /api/calls/start {channel_id, phone, video, sdp} */
    public function start(Request $request): JsonResponse
    {
        $data = $request->validate([
            'channel_id' => 'required|uuid', 'phone' => 'required|string|max:30', 'video' => 'boolean', 'sdp' => 'required|string|max:20000',
        ]);

        return $this->run(fn (Viewer $v) => $this->calls->start($v, $this->channel($v, $data['channel_id'], true), $data['phone'], (bool) ($data['video'] ?? false), $data['sdp']));
    }

    /** POST /api/calls/test {channel_id, sdp}: testa se o áudio do navegador chega à BOB, sem ligar para ninguém. */
    public function test(Request $request): JsonResponse
    {
        $data = $request->validate(['channel_id' => 'required|uuid', 'sdp' => 'required|string|max:20000']);

        return $this->run(fn (Viewer $v) => $this->calls->test($v, $this->channel($v, $data['channel_id'], true), $data['sdp']));
    }

    /** POST /api/calls/{call}/answer {sdp} */
    public function answer(Request $request, string $call): JsonResponse
    {
        $sdp = (string) $request->validate(['sdp' => 'required|string|max:20000'])['sdp'];

        return $this->run(fn (Viewer $v) => $this->calls->answer($v, $this->calls->authorized($v, $call), $sdp));
    }

    /** GET /api/calls/{call}/offer: oferta de mídia da Meta para o navegador atender (API oficial). */
    public function offer(string $call): JsonResponse
    {
        return $this->run(function (Viewer $v) use ($call) {
            $row = $this->calls->authorized($v, $call);
            abort_unless(($row['provider'] ?? null) === 'meta' && $row['status'] === 'ringing' && ! empty($row['remote_sdp']), 409, 'A ligação não está mais tocando.');

            return ['sdp' => $row['remote_sdp']];
        });
    }

    /** GET /api/calls/permission?channel_id=&contact_id= : o contato deixou ligar? (API oficial) */
    public function permission(Request $request): JsonResponse
    {
        $data = $request->validate(['channel_id' => 'required|uuid', 'contact_id' => 'required|uuid']);

        return $this->run(fn (Viewer $v) => $this->calls->permission($this->metaChannel($v, $data['channel_id']), $this->contact($v, $data['contact_id'])));
    }

    /** POST /api/calls/permission {channel_id, contact_id, ticket_id?}: manda "Podemos te ligar?". */
    public function requestPermission(Request $request): JsonResponse
    {
        $data = $request->validate(['channel_id' => 'required|uuid', 'contact_id' => 'required|uuid', 'ticket_id' => 'nullable|uuid']);

        return $this->run(function (Viewer $v) use ($data) {
            $contact = $this->contact($v, $data['contact_id']);
            $ticket = ! empty($data['ticket_id']) ? Store::system()->find('tickets', $data['ticket_id']) : null;
            $ticketId = $ticket && $ticket['contact_id'] === $contact['id'] ? $ticket['id'] : null;

            return $this->calls->requestPermission($v, $this->metaChannel($v, $data['channel_id']), $contact, $ticketId);
        });
    }

    /** GET/PUT /api/channels/{channel}/whatsapp-official/calls: ligações no número oficial (administrador). */
    public function officialSettings(string $channel): JsonResponse
    {
        return $this->run(function (Viewer $v) use ($channel) {
            $ch = $this->metaChannel($v, $channel, true);
            $cfg = (array) ($ch['config'] ?? []);

            return ['enabled' => (bool) ($cfg['calls_enabled'] ?? false), 'record' => (bool) ($cfg['calls_record'] ?? false),
                'transcribe' => (bool) ($cfg['calls_transcribe'] ?? false), 'hide_icon' => (bool) ($cfg['calls_hide_icon'] ?? false),
                'hours' => (bool) ($cfg['calls_hours'] ?? false), 'agents' => CallService::agents($ch), 'members' => $this->calls->members($ch)];
        });
    }

    public function officialSettingsSave(Request $request, string $channel): JsonResponse
    {
        $data = $request->validate([
            'enabled' => 'sometimes|boolean', 'record' => 'sometimes|boolean', 'transcribe' => 'sometimes|boolean',
            'hide_icon' => 'sometimes|boolean', 'hours' => 'sometimes|boolean',
            'agents' => 'sometimes|array|max:500', 'agents.*' => 'uuid',
        ]);

        return $this->run(function (Viewer $v) use ($channel, $data) {
            $ch = $this->metaChannel($v, $channel, true);
            if (array_key_exists('agents', $data)) {
                $ch = $this->calls->setAgents($ch, $data['agents']);
            }
            $patch = [];
            foreach (['enabled' => 'calls_enabled', 'record' => 'calls_record', 'transcribe' => 'calls_transcribe', 'hide_icon' => 'calls_hide_icon', 'hours' => 'calls_hours'] as $in => $key) {
                if (array_key_exists($in, $data)) {
                    $patch[$key] = (bool) $data[$in];
                }
            }
            if ($patch) {
                $ch = $this->calls->saveMetaSettings($ch, $patch);
            }

            return ['ok' => true, 'agents' => CallService::agents($ch)];
        });
    }

    /** POST /api/calls/{call}/reject */
    public function reject(string $call): JsonResponse
    {
        return $this->run(fn (Viewer $v) => ['call' => $this->calls->reject($v, $this->calls->authorized($v, $call))]);
    }

    /** POST /api/calls/{call}/hangup */
    public function hangup(string $call): JsonResponse
    {
        return $this->run(fn (Viewer $v) => ['call' => $this->calls->hangup($v, $this->calls->authorized($v, $call))]);
    }

    /** POST /api/calls/{call}/mute {muted} */
    public function mute(Request $request, string $call): JsonResponse
    {
        $muted = (bool) $request->validate(['muted' => 'required|boolean'])['muted'];

        return $this->run(fn (Viewer $v) => ['call' => $this->calls->mute($v, $this->calls->authorized($v, $call), $muted)]);
    }

    /** POST /api/calls/{call}/camera {on} */
    public function camera(Request $request, string $call): JsonResponse
    {
        $on = (bool) $request->validate(['on' => 'required|boolean'])['on'];

        return $this->run(fn (Viewer $v) => ['call' => $this->calls->camera($v, $this->calls->authorized($v, $call), $on)]);
    }

    /** POST /api/calls/{call}/transfer {user_id}: pede para outro atendente assumir. */
    public function transfer(Request $request, string $call): JsonResponse
    {
        $to = (string) $request->validate(['user_id' => 'required|uuid'])['user_id'];

        return $this->run(fn (Viewer $v) => ['call' => $this->calls->requestTransfer($v, $this->calls->authorized($v, $call), $to)]);
    }

    /** POST /api/calls/{call}/take {sdp}: aceita a transferência (ou o administrador puxa a chamada). */
    public function take(Request $request, string $call): JsonResponse
    {
        $sdp = (string) $request->validate(['sdp' => 'required|string|max:20000'])['sdp'];

        return $this->run(fn (Viewer $v) => $this->calls->acceptTransfer($v, $this->calls->authorized($v, $call), $sdp));
    }

    /** GET/PUT /api/channels/{channel}/whatsapp-bob/calls: chamadas ligadas no canal (administrador). */
    public function channelSettings(string $channel): JsonResponse
    {
        return $this->run(function (Viewer $v) use ($channel) {
            $ch = $this->channel($v, $channel, false, true);
            $out = ['enabled' => (bool) ($ch['config']['calls_enabled'] ?? false), 'agents' => CallService::agents($ch), 'members' => $this->calls->members($ch),
                'record' => (bool) ($ch['config']['calls_record'] ?? false), 'transcribe' => (bool) ($ch['config']['calls_transcribe'] ?? false),
                'can_transcribe' => Transcriber::available((string) $ch['tenant_id']), 'menu_id' => $ch['config']['call_menu_id'] ?? null];
            try {
                $out += $this->calls->settings($ch);
            } catch (EvolutionGoException $e) {
                // A BOB fora do ar não impede o administrador de ver e escolher os atendentes
                $out['bob_error'] = $e->friendly();
            } catch (ChannelException $e) {
                $out['bob_error'] = $e->getMessage();
            }

            return $out;
        });
    }

    public function channelSettingsSave(Request $request, string $channel): JsonResponse
    {
        $data = $request->validate([
            'enabled' => 'sometimes|boolean',
            'agents' => 'sometimes|array|max:500', // lista vazia = todos recebem
            'agents.*' => 'uuid',
            'record' => 'sometimes|boolean',
            'transcribe' => 'sometimes|boolean',
            'menu_id' => 'sometimes|nullable|uuid',
        ]);
        abort_unless($data !== [], 422, 'Informe enabled, agents, record ou transcribe.');

        return $this->run(function (Viewer $v) use ($channel, $data) {
            $ch = $this->channel($v, $channel, false, true);
            $res = [];
            if (array_key_exists('agents', $data)) {
                $ch = $this->calls->setAgents($ch, $data['agents']);
            }
            if (array_key_exists('enabled', $data)) {
                $res = $this->calls->setEnabled($ch, (bool) $data['enabled']);
                $ch = $res['channel'];
            }
            if (array_key_exists('menu_id', $data)) {
                abort_if($data['menu_id'] && ! Store::system()->exists('call_menus', ['id' => $data['menu_id'], 'tenant_id' => $ch['tenant_id']]), 422, 'Menu de voz não encontrado.');
                $ch = app(WhatsappBobService::class)->mergeConfig($ch, ['call_menu_id' => $data['menu_id']]);
            }
            if (array_key_exists('record', $data) || array_key_exists('transcribe', $data)) {
                $ch = $this->calls->setRecording($ch, $data['record'] ?? null, $data['transcribe'] ?? null);
            }
            $res['channel'] = EvolutionGoController::present($ch);
            $res['agents'] = CallService::agents($ch);
            $res['record'] = (bool) ($ch['config']['calls_record'] ?? false);
            $res['transcribe'] = (bool) ($ch['config']['calls_transcribe'] ?? false);
            $res['menu_id'] = $ch['config']['call_menu_id'] ?? null;

            return $res;
        });
    }

    /** POST /api/calls/menus/speech {text, voice}: áudio do menu de voz criado com IA (administrador). */
    public function menuSpeech(Request $request): JsonResponse
    {
        $data = $request->validate(['text' => 'required|string|max:500', 'voice' => 'sometimes|string|max:20', 'tenant_id' => 'sometimes|uuid']);

        return $this->run(function (Viewer $v) use ($data) {
            $tenantId = $data['tenant_id'] ?? ($v->tenantIds[0] ?? null);
            abort_unless($tenantId && $v->isAdminOf($tenantId), 403, 'Só o administrador cria os áudios do menu de voz.');
            try {
                return ['url' => app(CallMenus::class)->speech($tenantId, $data['text'], $data['voice'] ?? 'coral')];
            } catch (\RuntimeException $e) {
                abort(422, $e->getMessage());
            }
        });
    }

    // ------------------------------------------------------------------

    private function channel(Viewer $viewer, string $id, bool $needCalls = false, bool $admin = false): array
    {
        abort_unless(Str::isUuid($id), 404, 'Canal não encontrado.');
        $channel = Store::system()->find('channels', $id);
        abort_if(! $channel || ($channel['type'] !== WhatsappBobService::TYPE && ! CallService::isMeta($channel)) || ! $viewer->canAccessTenant($channel['tenant_id']), 404, 'Canal não encontrado.');
        abort_if($admin && ! $viewer->isAdminOf($channel['tenant_id']), 403, 'Apenas administradores da empresa ligam as chamadas.');
        if ($needCalls && empty($channel['config']['calls_enabled'])) {
            throw new ChannelException('As chamadas estão desligadas neste canal. Ligue na tela Chamadas ou em Canais › Conexão › Chamadas de voz e vídeo.');
        }

        return $channel;
    }

    private function metaChannel(Viewer $viewer, string $id, bool $admin = false): array
    {
        $channel = $this->channel($viewer, $id, false, $admin);
        abort_unless(CallService::isMeta($channel), 404, 'Canal não encontrado.');

        return $channel;
    }

    private function contact(Viewer $viewer, string $id): array
    {
        $contact = Store::system()->find('contacts', $id);
        abort_if(! $contact || ! $viewer->canAccessTenant($contact['tenant_id']), 404, 'Contato não encontrado.');

        return $contact;
    }

    private function run(Closure $action): JsonResponse
    {
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);
        try {
            $result = $action($viewer);
        } catch (EvolutionGoException $e) {
            $code = match (true) {
                $e->isUnreachable() => 503,
                $e->status === 404 => 404,
                $e->status === 409 => 409,
                $e->status === 412 => 412,
                default => 422,
            };

            return response()->json(['error' => $e->friendly(), 'code' => $e->apiCode ?? 'WHATSAPP_BOB_ERROR'], $code);
        } catch (ChannelException $e) {
            return response()->json(['error' => $e->getMessage(), 'code' => 'CHANNEL_ERROR'], 422);
        }

        return response()->json($result);
    }
}
