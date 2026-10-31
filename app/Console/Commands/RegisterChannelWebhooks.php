<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Console\Commands;

use App\Jobs\RegisterChannelWebhook;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Recadastra nos provedores o webhook de todos os canais ativos (após trocar o domínio). */
class RegisterChannelWebhooks extends Command
{
    protected $signature = 'channels:register-webhooks';

    protected $description = 'Recadastra os webhooks dos canais com o endereço atual (APP_URL)';

    public function handle(): int
    {
        $ids = DB::table('channels')->where('status', 'active')->whereIn('type', RegisterChannelWebhook::AUTO)->pluck('id');
        foreach ($ids as $id) {
            dispatch(new RegisterChannelWebhook($id));
        }
        $this->info('Canais enviados para recadastro: '.count($ids));

        return self::SUCCESS;
    }
}
