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
 * Super Admin › API WhatsApp BOB: saúde, licença (da Evolution Go, exigida pelo motor),
 * provisionamento, commit instalado e se há código novo no repositório da BOB.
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
            // Condição 1.b da licença da Evolution Go: aviso visível aos administradores
            'notice' => 'A API WhatsApp BOB é baseada na Evolution Go (Evolution Foundation, Apache 2.0 com condições). Não é afiliada à Evolution Foundation.',
            'links' => [
                'bob' => 'https://github.com/'.config('whatsapp-bob.repo'),
                'evolution_go' => 'https://github.com/evolution-foundation/evolution-go',
                'license' => 'https://github.com/'.config('whatsapp-bob.repo').'/blob/main/LICENSE',
            ],
        ];
    }
}
