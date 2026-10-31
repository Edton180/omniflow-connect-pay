<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use App\Http\Controllers\Admin\EvolutionGoServerController;
use App\Http\Controllers\FilesController;
use App\Http\Controllers\SpaController;
use Illuminate\Support\Facades\Route;

// Arquivos enviados (avatares, logos, mídias das conversas, comprovantes)
Route::get('/files/{bucket}/{path}', [FilesController::class, 'show'])
    ->where('path', '.*')
    ->name('files.show');

// Retorno do portal de licenças da Evolution Foundation
Route::get('/evolution-go/license/callback', [EvolutionGoServerController::class, 'licenseCallback'])
    ->middleware('auth')
    ->name('evolution-go.license.callback');

// Qualquer outra rota é uma tela da interface React
Route::get('/{any?}', SpaController::class)
    ->where('any', '^(?!api/|build/|files/|up$).*$')
    ->name('spa');
