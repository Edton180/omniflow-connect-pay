<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use App\Http\Controllers\Admin\EvolutionGoServerController;
use App\Http\Controllers\FilesController;
use App\Http\Controllers\InstallController;
use App\Http\Controllers\ManualController;
use App\Http\Controllers\SeoController;
use App\Http\Controllers\SpaController;
use Illuminate\Support\Facades\Route;

// Instalação pelo navegador (cPanel, computador, hospedagem). Fecha sozinha depois de instalado.
Route::get('/install', [InstallController::class, 'show'])->name('install.show');
Route::post('/install', [InstallController::class, 'store'])->name('install.store');

// Arquivos enviados (avatares, logos, mídias das conversas, comprovantes)
Route::get('/files/{bucket}/{path}', [FilesController::class, 'show'])
    ->where('path', '.*')
    ->name('files.show');

// Manual do sistema (docs/manual) com as capturas de tela
Route::get('/manual', [ManualController::class, 'show'])->name('manual');
Route::get('/manual/imagens/{path}', [ManualController::class, 'image'])->where('path', '[a-z0-9/-]+\.png');
Route::get('/manual/midia', [ManualController::class, 'tutorialMediaQuery']);
Route::get('/manual/tutoriais/{path}', [ManualController::class, 'tutorialMedia'])->where('path', '[a-z0-9/-]+\.(png|jpg|mp4|vtt)');

// Retorno do portal de licenças da Evolution Foundation
Route::get('/evolution-go/license/callback', [EvolutionGoServerController::class, 'licenseCallback'])
    ->middleware('auth')
    ->name('evolution-go.license.callback');
Route::get('/whatsapp-bob/license/callback', [\App\Http\Controllers\Admin\WhatsappBobServerController::class, 'licenseCallback'])
    ->middleware('auth')
    ->name('whatsapp-bob.license.callback');

// Painel da Evolution Go aberto já logado (super admin), passando pelo OmniFlow
Route::middleware(['auth', \App\Http\Middleware\RequireTwoFactor::class])->group(function () {
    Route::get('/evolution-go/painel', [\App\Http\Controllers\Admin\EvolutionGoManagerController::class, 'open']);
    Route::get('/manager/{path?}', [\App\Http\Controllers\Admin\EvolutionGoManagerController::class, 'asset'])->where('path', '.*');
    Route::any('/evolution-go/painel/api/{path?}', [\App\Http\Controllers\Admin\EvolutionGoManagerController::class, 'api'])
        ->where('path', '.*')->withoutMiddleware(\Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class);
});

// O que os buscadores leem: o que podem visitar e a lista de páginas públicas
// Login integrado: link de uso único criado pela API (POST /api/v1/login-link)
Route::get('/entrar/link/{token}', \App\Http\Controllers\Public\LoginLinkController::class)->middleware('throttle:30,1');

Route::get('/robots.txt', [SeoController::class, 'robots'])->name('seo.robots');
Route::get('/sitemap.xml', [SeoController::class, 'sitemap'])->name('seo.sitemap');

// Qualquer outra rota é uma tela da interface React
Route::get('/{any?}', SpaController::class)
    ->where('any', '^(?!api/|build/|files/|install$|manual(/|$)|manager(/|$)|evolution-go/painel|up$).*$')
    ->name('spa');
