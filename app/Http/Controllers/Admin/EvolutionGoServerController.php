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
    /** Serviço e provisionador do motor (a API WhatsApp BOB troca estes dois). */
    protected function service(): EvolutionGoService
    {
        return app(EvolutionGoService::class);
    }

    protected function provisioner(): EvolutionGoProvisioner
    {
        return app(EvolutionGoProvisioner::class);
    }

    /** Tela do super admin e rota de retorno da licença. */
    protected function adminPath(): string
    {
        return '/admin/evolution-go';
    }

    protected function callbackRoute(): string
    {
        return 'evolution-go.license.callback';
    }

    /** Versão fixada no OmniFlow (arquivo em infra/). */
    protected function pinnedVersion(): ?string
    {
        return trim((string) @file_get_contents(base_path('infra/evolution-go/VERSION'))) ?: null;
    }

    /** Dados extras da tela (a BOB acrescenta repositório e aviso de origem). */
    protected function extra(): array
    {
        return [];
    }

    private function cfg(string $key, mixed $default = null): mixed
    {
        return config($this->service()::CONFIG.'.'.$key, $default);
    }

    public function show(): JsonResponse
    {
        $this->authorizeSuperAdmin();
        $client = EvolutionGoClient::fromConfig($this->service()::CONFIG);
        $enabled = (bool) $this->cfg('enabled');
        $online = $enabled && $client->isOnline();
        $license = null;
        if ($online) {
            try {
                $license = $client->licenseStatus();
            } catch (EvolutionGoException $e) {
                $license = ['status' => 'unknown', 'error' => $e->friendly()];
            }
        }
        $channels = Store::system()->all('channels', ['type' => $this->service()::TYPE], ['created_at' => 'asc'], null, 'id,name,tenant_id,status,config');

        return response()->json([
            'enabled' => $enabled,
            'url' => $this->cfg('url'),
            'has_api_key' => $this->cfg('api_key') !== '',
            'webhook_base_url' => $this->cfg('webhook_base_url') ?: config('app.url'),
            'online' => $online,
            'license' => $license ? ['status' => $license['status'] ?? 'unknown', 'instance_id' => $license['instance_id'] ?? null] : null,
            'pinned_version' => $this->pinnedVersion(),
            'provisioning' => $this->provisioner()::lastResult(),
            'auto_provision' => (bool) $this->cfg('provision.auto'),
            'channels' => array_map(fn ($c) => [
                'id' => $c['id'],
                'name' => $c['name'],
                'tenant_id' => $c['tenant_id'],
                'status' => $c['status'],
                'instance' => $c['config']['instance_name'] ?? null,
                'phone' => $c['config']['phone'] ?? null,
                'connection_state' => $c['config']['connection_state'] ?? null,
            ], $channels),
        ] + $this->extra());
    }

    public function provision(): JsonResponse
    {
        $this->authorizeSuperAdmin();

        return response()->json($this->provisioner()->run());
    }

    /** Inicia o cadastro da licença: devolve o link do portal da Evolution Foundation. */
    public function registerLicense(): JsonResponse
    {
        $this->authorizeSuperAdmin();
        try {
            $res = EvolutionGoClient::fromConfig($this->service()::CONFIG)->registerLicense(route($this->callbackRoute()));
        } catch (EvolutionGoException $e) {
            return response()->json(['error' => $e->friendly()], 422);
        }

        return response()->json([
            'status' => $res['status'] ?? 'pending',
            'register_url' => $res['register_url'] ?? null,
        ]);
    }

    /** Volta do portal de licenças com ?code=...: ativa e provisiona. */
    public function licenseCallback(Request $request): RedirectResponse
    {
        $this->authorizeSuperAdmin();
        $code = (string) $request->query('code', '');
        if ($code === '') {
            return redirect($this->adminPath().'?license=missing_code');
        }
        try {
            EvolutionGoClient::fromConfig($this->service()::CONFIG)->activateLicense($code);
        } catch (EvolutionGoException $e) {
            return redirect($this->adminPath().'?license=error&message='.rawurlencode($e->friendly()));
        }
        $this->provisioner()->run();

        return redirect($this->adminPath().'?license=active');
    }

    protected function authorizeSuperAdmin(): void
    {
        abort_unless(Viewer::current()->isSuperAdmin, 403, 'Apenas o super admin gerencia o servidor da '.$this->service()::LABEL.'.');
    }
}
