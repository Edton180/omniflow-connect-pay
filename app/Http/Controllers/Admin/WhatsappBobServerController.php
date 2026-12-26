<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Admin;

use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\EvolutionGo\EvolutionGoService;
use App\Services\System\UpdateService;
use App\Services\WhatsappBob\WhatsappBobProvisioner;
use App\Services\WhatsappBob\WhatsappBobService;
use Illuminate\Http\JsonResponse;

/**
 * Super Admin › API WhatsApp BOB: saúde, painel próprio da BOB, provisionamento, commit instalado
 * e se há código novo no repositório da BOB. A BOB não tem chave de ativação; o uso comercial pede licença comercial do autor.
 */
class WhatsappBobServerController extends EvolutionGoServerController
{
    protected function service(): EvolutionGoService
    {
        return app(WhatsappBobService::class);
    }

    protected function provisioner(): EvolutionGoProvisioner
    {
        return app(WhatsappBobProvisioner::class);
    }

    protected function adminPath(): string
    {
        return '/admin/whatsapp-bob';
    }

    protected function callbackRoute(): string
    {
        return 'whatsapp-bob.license.callback';
    }

    protected function pinnedVersion(): ?string
    {
        return null; // a BOB sempre segue o último commit do repositório dela
    }

    protected function extra(): array
    {
        return [
            'public_url' => config('whatsapp-bob.public_url') ?: null,
            'update' => app(UpdateService::class)->bobStatus(),
            'install_command' => \App\Services\System\UpdateAgent::serverCommand('scripts/whatsapp-bob.sh instalar'),
            'panel_url' => config('whatsapp-bob.public_url') ? rtrim((string) config('whatsapp-bob.public_url'), '/').'/painel/' : null,
            'notice' => 'A API WhatsApp BOB tem motor próprio sobre a biblioteca whatsmeow e painel web próprio. Não há chave de ativação. O uso sem fins comerciais é gratuito; o uso comercial por empresas exige uma licença comercial do autor.',
            'links' => [
                'bob' => 'https://github.com/'.config('whatsapp-bob.repo'),
                'license' => 'https://github.com/'.config('whatsapp-bob.repo').'/blob/main/LICENSE',
                'commercial_license' => 'https://github.com/'.config('whatsapp-bob.repo').'/blob/main/LICENCA-COMERCIAL.md',
            ],
        ];
    }

    /**
     * Chave global da BOB (GLOBAL_API_KEY), para entrar no painel próprio da BOB. Só o super admin
     * vê, e só quando pede (não vai junto do status da tela).
     */
    public function apiKey(): JsonResponse
    {
        $this->authorizeSuperAdmin();
        $key = (string) config('whatsapp-bob.api_key');

        return response()->json([
            'api_key' => $key !== '' ? $key : null,
            'command' => \App\Services\System\UpdateAgent::serverCommand('scripts/whatsapp-bob.sh chave'),
        ]);
    }
}
