<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteador do servidor embutido do PHP (php artisan serve / instalar.sh --local / instalar-windows.bat).
 * Sobe os limites de memória e tempo só neste servidor de testes, para a instalação (migrations e
 * cadastros iniciais) não cair no meio. Em produção (Nginx, Apache, cPanel) este arquivo não é usado.
 */

@ini_set('memory_limit', '512M');
@set_time_limit(0);
@ini_set('display_errors', '0');

$uri = urldecode((string) parse_url((string) $_SERVER['REQUEST_URI'], PHP_URL_PATH));

// Arquivos estáticos (css, js, imagens) são servidos direto pelo servidor embutido.
if ($uri !== '/' && is_file(__DIR__.'/public'.$uri)) {
    return false;
}

require_once __DIR__.'/public/index.php';
