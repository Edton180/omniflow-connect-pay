<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Admin;

use App\Data\Store;
use App\Data\Viewer;
use App\Http\Controllers\Controller;
use App\Services\EvolutionGo\EvolutionGoClient;
use App\Services\EvolutionGo\EvolutionGoException;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\EvolutionGo\EvolutionGoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * Painel do super admin › Evolution Go: saúde do serviço, versão, ativação da
 * licença sem sair do OmniFlow e provisionamento manual.
 */
class EvolutionGoServerController extends Controller
{
    public function show(): JsonResponse
    {
        $this->authorizeSuperAdmin();
        $client = EvolutionGoClient::fromConfig();
        $enabled = (bool) config('evolution-go.enabled');
        $online = $enabled && $client->isOnline();
        $license = null;
        if ($online) {
            try {
                $license = $client->licenseStatus();
            } catch (EvolutionGoException $e) {
                $license = ['status' => 'unknown', 'error' => $e->friendly()];
            }
        }
        $channels = Store::system()->all('channels', ['type' => EvolutionGoService::TYPE], ['created_at' => 'asc'], null, 'id,name,tenant_id,status,config');

        return response()->json([
            'enabled' => $enabled,
            'url' => config('evolution-go.url'),
            'has_api_key' => config('evolution-go.api_key') !== '',
            'webhook_base_url' => config('evolution-go.webhook_base_url') ?: config('app.url'),
            'online' => $online,
            'license' => $license ? ['status' => $license['status'] ?? 'unknown', 'instance_id' => $license['instance_id'] ?? null] : null,
            'pinned_version' => trim((string) @file_get_contents(base_path('infra/evolution-go/VERSION'))) ?: null,
            'provisioning' => EvolutionGoProvisioner::lastResult(),
            'auto_provision' => (bool) config('evolution-go.provision.auto'),
            'channels' => array_map(fn ($c) => [
                'id' => $c['id'],
                'name' => $c['name'],
                'tenant_id' => $c['tenant_id'],
                'status' => $c['status'],
                'instance' => $c['config']['instance_name'] ?? null,
                'phone' => $c['config']['phone'] ?? null,
                'connection_state' => $c['config']['connection_state'] ?? null,
            ], $channels),
        ]);
    }

    public function provision(EvolutionGoProvisioner $provisioner): JsonResponse
    {
        $this->authorizeSuperAdmin();

        return response()->json($provisioner->run());
    }

    /** Inicia o cadastro da licença: devolve o link do portal da Evolution Foundation. */
    public function registerLicense(): JsonResponse
    {
        $this->authorizeSuperAdmin();
        try {
            $res = EvolutionGoClient::fromConfig()->registerLicense(route('evolution-go.license.callback'));
        } catch (EvolutionGoException $e) {
            return response()->json(['error' => $e->friendly()], 422);
        }

        return response()->json([
            'status' => $res['status'] ?? 'pending',
            'register_url' => $res['register_url'] ?? null,
        ]);
    }

    /** Volta do portal de licenças com ?code=...: ativa e provisiona. */
    public function licenseCallback(Request $request, EvolutionGoProvisioner $provisioner): RedirectResponse
    {
        $this->authorizeSuperAdmin();
        $code = (string) $request->query('code', '');
        if ($code === '') {
            return redirect('/super-admin/evolution-go?license=missing_code');
        }
        try {
            EvolutionGoClient::fromConfig()->activateLicense($code);
        } catch (EvolutionGoException $e) {
            return redirect('/super-admin/evolution-go?license=error&message='.rawurlencode($e->friendly()));
        }
        $provisioner->run();

        return redirect('/super-admin/evolution-go?license=active');
    }

    private function authorizeSuperAdmin(): void
    {
        abort_unless(Viewer::current()->isSuperAdmin, 403, 'Apenas o super admin gerencia o servidor da Evolution Go.');
    }
}
