<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cabeçalhos de segurança em todas as respostas, em qualquer hospedagem (Docker, VPS, cPanel):
 * o navegador não adivinha tipos de arquivo, o sistema não abre dentro de página de terceiros
 * (clickjacking), não vaza o endereço completo para outros sites e, sob HTTPS, passa a recusar
 * conexão sem criptografia (HSTS).
 */
class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $headers = $response->headers;

        $defaults = [
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'SAMEORIGIN',
            'Referrer-Policy' => 'strict-origin-when-cross-origin',
            'Permissions-Policy' => 'camera=(self), microphone=(self), geolocation=(self), display-capture=(self), payment=(), usb=(), serial=(), bluetooth=()',
            'Cross-Origin-Opener-Policy' => 'same-origin-allow-popups',
            'X-Permitted-Cross-Domain-Policies' => 'none',
            // Trava o que não depende de onde vêm scripts e imagens (a interface usa mídias de vários canais)
            'Content-Security-Policy' => "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
        ];
        foreach ($defaults as $name => $value) {
            if (! $headers->has($name)) {
                $headers->set($name, $value);
            }
        }
        if ($request->isSecure() && (int) config('omniflow.hsts_max_age', 31536000) > 0 && ! $headers->has('Strict-Transport-Security')) {
            $headers->set('Strict-Transport-Security', 'max-age='.(int) config('omniflow.hsts_max_age', 31536000));
        }
        $headers->remove('X-Powered-By');

        return $response;
    }
}
