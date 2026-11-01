@echo off
rem OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
rem Auto instalador para usar no Windows (localhost). De dois cliques neste arquivo.
rem Precisa do PHP 8.3+ e do MySQL/MariaDB: o Laragon traz tudo pronto (veja docs\instalacao\computador.md).
rem Use o pacote omniflow.zip (aba Releases do GitHub): ele ja vem com as bibliotecas e a interface compilada.
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title OmniFlow - instalador

echo.
echo  OmniFlow - instalacao no computador
echo  -----------------------------------
echo.

where php >nul 2>nul
if errorlevel 1 (
    echo  [X] PHP nao encontrado. Instale o Laragon ou o XAMPP e abra este arquivo pelo terminal dele.
    echo      Passo a passo: docs\instalacao\computador.md
    goto fim
)
php -r "exit(version_compare(PHP_VERSION, '8.3.0', '>=') ? 0 : 1);"
if errorlevel 1 (
    echo  [X] E preciso o PHP 8.3 ou mais novo. No Laragon: Menu ^> PHP ^> Versao.
    goto fim
)
for %%e in (pdo_mysql mbstring openssl fileinfo gd zip curl) do (
    php -m | findstr /i /x "%%e" >nul || (
        echo  [X] Extensao do PHP desativada: %%e. Ative no php.ini ^(linha extension=%%e^).
        goto fim
    )
)
echo  [OK] PHP e extensoes

if exist vendor\autoload.php (
    echo  [OK] Bibliotecas ja instaladas
) else (
    echo  Instalando as bibliotecas, aguarde...
    where composer >nul 2>nul
    if errorlevel 1 (
        php -r "copy('https://getcomposer.org/installer', 'composer-setup.php');"
        php composer-setup.php --quiet
        del composer-setup.php
        php composer.phar install --no-dev --prefer-dist --optimize-autoloader --no-interaction
    ) else (
        call composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction
    )
    if not exist vendor\autoload.php (
        echo  [X] As bibliotecas nao foram instaladas. Confira a internet ou use o pacote omniflow.zip.
        goto fim
    )
    echo  [OK] Bibliotecas instaladas
)

if exist public\build\index.html (
    echo  [OK] Interface compilada
) else (
    where npm >nul 2>nul
    if errorlevel 1 (
        echo  [X] Falta a interface compilada ^(public\build^). Use o pacote omniflow.zip ou instale o Node.js 22+.
        goto fim
    )
    echo  Compilando a interface, aguarde alguns minutos...
    call npm ci --no-audit --no-fund
    call npm run build
    if not exist public\build\index.html (
        echo  [X] A interface nao compilou. Veja a mensagem acima.
        goto fim
    )
    echo  [OK] Interface compilada
)

if not exist .env copy .env.example .env >nul
findstr /b "APP_KEY=base64:" .env >nul || php artisan key:generate --force --quiet
php artisan config:clear --quiet
php artisan route:clear --quiet
php artisan view:clear --quiet

set PORTA=8000
:porta
netstat -an | findstr /r /c:":%PORTA% .*LISTENING" >nul && (
    echo  [!] Porta %PORTA% ocupada, tentando a proxima
    set /a PORTA+=1
    goto porta
)

rem Tarefas agendadas (fila de envios, e-mail, pagamentos) numa janela minimizada.
start "OmniFlow - tarefas agendadas" /min cmd /c "for /l %%i in () do (if exist storage\app\installed.json php artisan schedule:run >nul 2>nul) & timeout /t 60 /nobreak >nul"

echo.
echo  Pronto! O navegador vai abrir em http://127.0.0.1:%PORTA%
echo  O instalador pede os dados do banco ^(no Laragon e no XAMPP: usuario root, senha em branco^).
echo  Deixe esta janela aberta enquanto usa o sistema. Para parar: feche esta janela e a de tarefas agendadas.
echo.
start "" "http://127.0.0.1:%PORTA%"
rem Servidor embutido do PHP com o roteador server.php (limites de memoria e tempo). Nao usa "artisan serve":
rem ele congela o .env antigo e reinicia ao gravar o .env, derrubando a instalacao no meio.
set QUEDAS=0
:servidor
php -S 127.0.0.1:%PORTA% -t public server.php
set /a QUEDAS+=1
if %QUEDAS% GEQ 5 (
    echo  [X] O servidor caiu 5 vezes. Veja o motivo em storage\logs\laravel.log
    goto fim
)
echo  [!] O servidor parou. Reiniciando em 3 segundos; se a instalacao estava rodando, clique em Instalar de novo.
timeout /t 3 /nobreak >nul
goto servidor

:fim
echo.
pause
