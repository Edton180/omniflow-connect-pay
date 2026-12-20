<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Calls;

use App\Data\Store;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\Calls\CallService;
use App\Services\Channels\ChannelException;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\WhatsappBob\WhatsappBobService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Softphone: chamadas de voz e vídeo do WhatsApp pelo navegador (canais da API WhatsApp BOB).
 * Prefixo: /api/calls. O navegador manda a oferta WebRTC (SDP) e recebe a resposta da BOB.
 */
class CallController extends Controller
{
    public function __construct(private readonly CallService $calls) {}

    /** Canais da empresa com chamadas: GET /api/calls/channels */
    public function channels(): JsonResponse
    {
        $viewer = Viewer::current();
        abort_if($viewer->isGuest(), 401);
        $rows = Store::as($viewer)->all('channels', ['type' => WhatsappBobService::TYPE], ['name' => 'asc']);
        $out = [];
        foreach ($rows as $ch) {
            $out[] = ['id' => $ch['id'], 'name' => $ch['name'], 'tenant_id' => $ch['tenant_id'], 'status' => $ch['status'] ?? null,
                'calls_enabled' => (bool) ($ch['config']['calls_enabled'] ?? false),
                // O administrador pode escolher quais atendentes recebem as chamadas do canal
                'can_receive' => CallService::canReceive($ch, $viewer->id)];
        }

        return response()->json(['channels' => $out]);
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
            $out = ['enabled' => (bool) ($ch['config']['calls_enabled'] ?? false), 'agents' => CallService::agents($ch), 'members' => $this->calls->members($ch)];
            try {
                $out += $this->calls->settings($ch);
            } catch (EvolutionGoException $e) {
                // A BOB fora do ar não impede o administrador de ver e escolher os atendentes
                $out['bob_error'] = $e->friendly();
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
        ]);
        abort_unless(array_key_exists('enabled', $data) || array_key_exists('agents', $data), 422, 'Informe enabled ou agents.');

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
            $res['channel'] = \App\Http\Controllers\Channels\EvolutionGoController::present($ch);
            $res['agents'] = CallService::agents($ch);

            return $res;
        });
    }

    // ------------------------------------------------------------------

    private function channel(Viewer $viewer, string $id, bool $needCalls = false, bool $admin = false): array
    {
        abort_unless(Str::isUuid($id), 404, 'Canal não encontrado.');
        $channel = Store::system()->find('channels', $id);
        abort_if(! $channel || $channel['type'] !== WhatsappBobService::TYPE || ! $viewer->canAccessTenant($channel['tenant_id']), 404, 'Canal não encontrado.');
        abort_if($admin && ! $viewer->isAdminOf($channel['tenant_id']), 403, 'Apenas administradores da empresa ligam as chamadas.');
        if ($needCalls && empty($channel['config']['calls_enabled'])) {
            throw new ChannelException('As chamadas estão desligadas neste canal. Ligue na tela Chamadas ou em Canais › Conexão › Chamadas de voz e vídeo.');
        }

        return $channel;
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
