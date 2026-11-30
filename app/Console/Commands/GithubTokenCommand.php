<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Services\System\UpdateService;
use Illuminate\Console\Command;

/**
 * Token do GitHub salvo no painel (Super Admin › Atualização › Acesso ao GitHub), para o instalador e
 * o script da API WhatsApp BOB baixarem o código de repositório privado. Só roda no servidor.
 *   php artisan omniflow:token-github     imprime o token (nada se não houver)
 */
class GithubTokenCommand extends Command
{
    protected $signature = 'omniflow:token-github';

    protected $description = 'Token do GitHub salvo pelo painel (usado pelo instalador)';

    public function handle(): int
    {
        if ($token = UpdateService::panelToken()) {
            $this->line($token);
        }

        return self::SUCCESS;
    }
}
