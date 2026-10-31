<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Channels;

use App\Data\Store;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelException;
use App\Services\EvolutionGo\EvolutionGoClient;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\EvolutionGo\EvolutionGoService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Ações da tela Canais › Evolution Go (administrador da empresa ou super admin).
 * Prefixo: /api/channels/{canal}/evolution-go
 */
class EvolutionGoController extends Controller
{
    public function __construct(private readonly EvolutionGoService $service) {}

    /** Servidor (local ou próprio), nome da instância e credenciais do servidor próprio. */
    public function configure(Request $request, string $channel): JsonResponse
    {
        $data = $request->validate([
            'server' => 'required|in:local,custom',
            'server_url' => 'nullable|required_if:server,custom|url|max:255',
            'api_key' => 'nullable|string|max:255',
            'instance_name' => ['nullable', 'string', 'max:60', 'regex:/^[A-Za-z0-9_.-]+$/'],
        ]);

        return $this->run($channel, function (array $ch) use ($data) {
            $patch = ['server' => $data['server'], 'server_url' => $data['server'] === 'custom' ? rtrim((string) $data['server_url'], '/') : null];
            if (! empty($data['instance_name']) && empty($ch['config']['instance_id'])) {
                $patch['instance_name'] = $data['instance_name'];
            }
            if ($data['server'] === 'custom' && ! empty($data['api_key'])) {
                $ch = ChannelCredentials::put($ch, ['api_key' => $data['api_key']]);
            }
            if ($data['server'] === 'custom') {
                // Valida o servidor informado antes de salvar
                $creds = ChannelCredentials::get($ch);
                $client = EvolutionGoClient::custom($patch['server_url'], (string) ($creds['api_key'] ?? ''));
                if (! $client->isOnline()) {
                    throw new ChannelException('O servidor informado não respondeu em /server/ok.');
                }
                $client->listInstances();
            }

            return ['channel' => $this->service->mergeConfig($ch, $patch)];
        });
    }

    public function connect(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->connect($ch)]);
    }

    public function qr(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => $this->service->qrCode($ch));
    }

    public function pair(Request $request, string $channel): JsonResponse
    {
        $phone = (string) $request->validate(['phone' => 'required|string|max:20'])['phone'];

        return $this->run($channel, fn (array $ch) => $this->service->pairingCode($ch, $phone));
    }

    public function status(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->refreshStatus($ch)]);
    }

    public function reconnect(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->reconnect($ch)]);
    }

    public function disconnect(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->disconnect($ch)]);
    }

    public function logout(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->logout($ch)]);
    }

    public function destroyInstance(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->deleteInstance($ch)]);
    }

    public function syncWebhook(string $channel): JsonResponse
    {
        return $this->run($channel, fn (array $ch) => ['channel' => $this->service->syncWebhook($ch)]);
    }

    /** Mensagem de teste para um número (botão "Testar envio"). */
    public function test(Request $request, string $channel): JsonResponse
    {
        $data = $request->validate(['to' => 'required|string|max:20', 'message' => 'nullable|string|max:1000']);

        return $this->run($channel, function (array $ch) use ($data) {
            $id = $this->service->sendText($ch, ['phone' => $data['to'], 'metadata' => []], $data['message'] ?: 'Mensagem de teste do OmniFlow ✅');

            return ['sent' => true, 'message_id' => $id];
        });
    }

    // ------------------------------------------------------------------

    private function run(string $channelId, Closure $action): JsonResponse
    {
        $channel = $this->authorizedChannel($channelId);
        try {
            $result = $action($channel);
        } catch (EvolutionGoException $e) {
            return response()->json(['error' => $e->friendly(), 'code' => $e->apiCode ?? 'EVOLUTION_GO_ERROR'], $e->isUnreachable() ? 503 : 422);
        } catch (ChannelException $e) {
            return response()->json(['error' => $e->getMessage(), 'code' => 'CHANNEL_ERROR'], 422);
        }
        if (isset($result['channel'])) {
            $result['channel'] = self::present($result['channel']);
        }

        return response()->json($result);
    }

    private function authorizedChannel(string $channelId): array
    {
        abort_unless(Str::isUuid($channelId), 404);
        $channel = Store::system()->find('channels', $channelId);
        abort_if(! $channel || $channel['type'] !== EvolutionGoService::TYPE, 404, 'Canal não encontrado.');
        $viewer = Viewer::current();
        abort_unless($viewer->isSuperAdmin || $viewer->isAdminOf($channel['tenant_id']), 403, 'Apenas administradores da empresa gerenciam canais.');

        return $channel;
    }

    /** Canal sem segredos, com o que a tela precisa. */
    public static function present(array $channel): array
    {
        $creds = ChannelCredentials::get($channel);
        unset($channel['credentials_encrypted']);
        $channel['has_instance_token'] = ! empty($creds['instance_token']);
        $channel['has_api_key'] = ! empty($creds['api_key']);

        return $channel;
    }
}
