@echo off
rem OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
rem Auto instalador para Windows 10/11. De dois cliques neste arquivo.
rem   Opcao 1: completo, com o WhatsApp pela Evolution Go (precisa do Docker Desktop).
rem   Opcao 2: simples, sem Docker (Laragon ou XAMPP): cria o banco e abre o instalador no navegador.
rem Guia passo a passo: docs\instalacao\windows.md
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title OmniFlow - instalador

if not exist artisan (
    echo  [X] Rode este arquivo de dentro da pasta do OmniFlow ^(onde fica o arquivo artisan^).
    goto fim
)

echo.
echo  OmniFlow - instalacao no Windows
echo  --------------------------------
echo.
echo   1^) Completo, com WhatsApp pela Evolution Go ^(recomendado; precisa do Docker Desktop^)
echo   2^) Simples, sem Docker ^(Laragon ou XAMPP^). WhatsApp so pela API oficial ou Evolution Go externa
echo.
set "OPCAO=%~1"
if not defined OPCAO set /p "OPCAO=  Escolha 1 ou 2 [1]: "
if not defined OPCAO set "OPCAO=1"
if "%OPCAO%"=="1" goto docker
if "%OPCAO%"=="2" goto simples
echo  [X] Opcao invalida: %OPCAO%
goto fim

rem ============================================================ 1. Docker Desktop
:docker
where docker >nul 2>nul
if errorlevel 1 (
    echo.
    echo  [X] Docker Desktop nao encontrado.
    echo      1. Baixe e instale: https://www.docker.com/products/docker-desktop
    echo      2. Reinicie o computador e abra o Docker Desktop uma vez ^(aceite os termos^).
    echo      3. Rode este arquivo de novo.
    echo      Passo a passo com imagens: docs\instalacao\windows.md
    goto fim
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\instalar-docker.ps1"
goto fim

rem ============================================================ 2. Laragon ou XAMPP
:simples
rem PHP: o do PATH ou o do Laragon/XAMPP (procura sozinho)
where php >nul 2>nul
if errorlevel 1 call :achar_php
where php >nul 2>nul
if errorlevel 1 (
    echo  [X] PHP nao encontrado. Instale o Laragon ^(https://laragon.org/download^) ou o XAMPP com PHP 8.3+.
    echo      Passo a passo: docs\instalacao\windows.md
    goto fim
)
php -r "exit(version_compare(PHP_VERSION, '8.3.0', '>=') ? 0 : 1);"
if errorlevel 1 (
    for /f "delims=" %%v in ('php -r "echo PHP_VERSION;"') do echo  [X] E preciso o PHP 8.3 ou mais novo ^(encontrado: %%v^).
    echo      Laragon: Menu ^> PHP ^> Version. XAMPP: instale a versao com PHP 8.3+.
    goto fim
)
set "FALTA="
for %%e in (pdo_mysql mbstring openssl tokenizer xml ctype json fileinfo gd zip curl dom zlib) do (
    php -m | findstr /i /x "%%e" >nul || set "FALTA=%%e"
)
if defined FALTA (
    echo  [X] Extensao do PHP desativada: %FALTA%. No php.ini, tire o ; da linha extension=%FALTA% e rode de novo.
    for /f "delims=" %%i in ('php -r "echo php_ini_loaded_file();"') do echo      php.ini em uso: %%i
    goto fim
)
for /f "delims=" %%v in ('php -r "echo PHP_VERSION;"') do echo  [OK] PHP %%v e extensoes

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
if not exist storage\app\installed.json call :criar_banco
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

rem Tarefas agendadas (fila de envios, e-mail, pagamentos) numa janela minimizada, a cada minuto.
start "OmniFlow - tarefas agendadas" /min cmd /c "for /l %%i in () do ((if exist storage\app\installed.json php artisan schedule:run >nul 2>nul) & timeout /t 60 /nobreak >nul)"

echo.
echo  Pronto! O navegador vai abrir em http://127.0.0.1:%PORTA%
if defined BANCO_OK (
    echo  No passo "Banco de dados" use: servidor 127.0.0.1, porta 3306, banco omniflow, usuario root, senha em branco.
) else (
    echo  O instalador pede os dados do banco ^(Laragon e XAMPP: usuario root, senha em branco^).
)
echo  Deixe esta janela aberta enquanto usa o sistema. Para parar: feche esta janela e a de tarefas agendadas.
echo.
start "" "http://127.0.0.1:%PORTA%"
rem Servidor embutido do PHP com o roteador server.php. Nao usa "artisan serve": ele congela o .env
rem antigo e reinicia ao gravar o .env, derrubando a instalacao no meio.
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

rem ------------------------------------------------------------ funcoes
:achar_php
for /d %%d in ("C:\laragon\bin\php\php-8*") do if exist "%%d\php.exe" set "PATH=%%d;%PATH%"
if exist "C:\xampp\php\php.exe" set "PATH=C:\xampp\php;%PATH%"
where php >nul 2>nul && echo  [OK] PHP encontrado no Laragon/XAMPP
exit /b 0

:criar_banco
rem Cria o banco "omniflow" no MySQL/MariaDB do Laragon ou do XAMPP (usuario root, senha em branco).
set "MYSQL="
where mysql >nul 2>nul && set "MYSQL=mysql"
if not defined MYSQL for /d %%d in ("C:\laragon\bin\mysql\*") do if exist "%%d\bin\mysql.exe" set "MYSQL=%%d\bin\mysql.exe"
if not defined MYSQL if exist "C:\xampp\mysql\bin\mysql.exe" set "MYSQL=C:\xampp\mysql\bin\mysql.exe"
if not defined MYSQL (
    echo  [!] MySQL nao encontrado: crie o banco omniflow no HeidiSQL ou no phpMyAdmin ^(veja o guia^).
    exit /b 0
)
"%MYSQL%" -uroot -h127.0.0.1 -e "CREATE DATABASE IF NOT EXISTS omniflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" >nul 2>nul
if errorlevel 1 (
    echo  [!] Nao deu para criar o banco: o MySQL esta ligado? ^(Laragon: Start All. XAMPP: Start no MySQL^)
    echo      Se o root tem senha, crie o banco omniflow pelo HeidiSQL/phpMyAdmin e informe no instalador.
    exit /b 0
)
php -r "$f='.env'; $t=file_get_contents($f); foreach (['DB_HOST'=>'127.0.0.1','DB_PORT'=>'3306','DB_DATABASE'=>'omniflow','DB_USERNAME'=>'root','DB_PASSWORD'=>''] as $k=>$v) { $t = preg_match('/^'.$k.'=.*$/m', $t) ? preg_replace('/^'.$k.'=.*$/m', $k.'='.$v, $t) : $t.PHP_EOL.$k.'='.$v; } file_put_contents($f, $t);"
set "BANCO_OK=1"
echo  [OK] Banco omniflow criado ^(usuario root, senha em branco^)
exit /b 0

:fim
echo.
pause
