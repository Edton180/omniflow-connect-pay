<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers;

use Illuminate\Http\Response;

/** Entrega a interface (React compilada em public/build) para qualquer rota de tela. */
class SpaController extends Controller
{
    public function __invoke(): Response
    {
        $index = public_path('build/index.html');
        if (! is_file($index)) {
            return response(
                '<!doctype html><meta charset="utf-8"><title>OmniFlow</title><body style="font-family:sans-serif;padding:40px">'.
                '<h1>Interface não compilada</h1><p>Rode <code>npm ci && npm run build</code> na pasta do OmniFlow.</p></body>',
                503
            );
        }

        return response((string) file_get_contents($index), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-cache, no-store, must-revalidate',
        ]);
    }
}
