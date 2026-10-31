<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use App\Http\Controllers\Admin\EvolutionGoServerController;
use Illuminate\Support\Facades\Route;

// Retorno do portal de licenças da Evolution Foundation
Route::get('/evolution-go/license/callback', [EvolutionGoServerController::class, 'licenseCallback'])
    ->middleware('auth')
    ->name('evolution-go.license.callback');
