<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Rotas /api. As rotas das telas usam a sessão (login) do grupo "web" com CSRF;
 * os webhooks são públicos e validados pelo segredo de cada integração.
 */

use App\Http\Controllers\Admin\EvolutionGoServerController;
use App\Http\Controllers\Channels\EvolutionGoController;
use App\Http\Controllers\Webhooks\EvolutionWebhookController;
use Illuminate\Support\Facades\Route;

// ------------------------------------------------------------------ webhooks
Route::prefix('webhooks')->middleware('throttle:webhooks')->group(function () {
    Route::post('evolution-go', [EvolutionWebhookController::class, 'global']);
    Route::post('evolution-go/{channel}/{secret}', [EvolutionWebhookController::class, 'channel'])
        ->where(['channel' => '[0-9a-fA-F-]{36}', 'secret' => '[A-Za-z0-9]{16,128}']);
});

// ------------------------------------------------------------------ telas (login)
Route::middleware(['web', 'auth'])->group(function () {
    Route::prefix('channels/{channel}/evolution-go')->controller(EvolutionGoController::class)->group(function () {
        Route::put('/', 'configure');
        Route::post('connect', 'connect');
        Route::get('qr', 'qr');
        Route::post('pair', 'pair');
        Route::get('status', 'status');
        Route::post('reconnect', 'reconnect');
        Route::post('disconnect', 'disconnect');
        Route::post('logout', 'logout');
        Route::delete('instance', 'destroyInstance');
        Route::post('webhook', 'syncWebhook');
        Route::post('test', 'test');
    });

    Route::prefix('evolution-go')->controller(EvolutionGoServerController::class)->group(function () {
        Route::get('server', 'show');
        Route::post('provision', 'provision');
        Route::post('license/register', 'registerLicense');
    });
});
