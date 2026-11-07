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

/**
 * Super Admin › API WhatsApp BOB: saúde, painel próprio da BOB, provisionamento, commit instalado
 * e se há código novo no repositório da BOB. A BOB não exige licença.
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
            'install_command' => 'sudo bash '.base_path('scripts/whatsapp-bob.sh').' instalar',
            'panel_url' => config('whatsapp-bob.public_url') ? rtrim((string) config('whatsapp-bob.public_url'), '/').'/painel/' : null,
            'notice' => 'A API WhatsApp BOB é livre (Apache 2.0), com motor próprio sobre a biblioteca whatsmeow e painel web próprio. Não precisa de licença.',
            'links' => [
                'bob' => 'https://github.com/'.config('whatsapp-bob.repo'),
                'license' => 'https://github.com/'.config('whatsapp-bob.repo').'/blob/main/LICENSE',
            ],
        ];
    }
}
