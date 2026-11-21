# OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
#
# Instalação completa no Windows com o Docker Desktop: OmniFlow, MySQL, fila, tarefas agendadas e a
# Evolution Go (WhatsApp), tudo em contêineres. Chamado pelo instalar-windows.bat (opção 1).
# Também roda sozinho:  powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-docker.ps1
# Pode rodar de novo quantas vezes quiser: mantém senhas, chaves e dados.
#
# Sem perguntas: defina antes as variáveis EMPRESA, ADMIN_NOME, ADMIN_EMAIL, ADMIN_SENHA, PORTA e
# EVOLUTION_EMAIL e rode com o parâmetro -Sim.

param([switch]$Sim)

$ErrorActionPreference = 'Stop'
$Raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $Raiz
$OmniEnv = Join-Path $Raiz '.env'
$EvoEnv = Join-Path $Raiz 'infra/evolution-go/.env'

function Titulo($t) { Write-Host ''; Write-Host $t -ForegroundColor White }
function Passo($t) { Write-Host "==> $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host " [OK] $t" -ForegroundColor Green }
function Aviso($t) { Write-Host " [!] $t" -ForegroundColor Yellow }
function Falha($t) {
    Write-Host " [X] $t" -ForegroundColor Red
    Write-Host '     Corrija e rode de novo: nada é perdido. Guia: docs\instalacao\windows.md'
    exit 1
}

# --- arquivos .env (UTF-8 sem BOM e fim de linha LF: o Docker não aceita outro formato) ---------
function Ler-Linhas($arq) {
    if (-not (Test-Path $arq)) { return @() }
    return @([IO.File]::ReadAllText($arq) -split "`r?`n")
}
function Gravar-Linhas($arq, $linhas) {
    $texto = (($linhas | Where-Object { $_ -ne $null }) -join "`n").TrimEnd("`n") + "`n"
    [IO.File]::WriteAllText($arq, $texto, (New-Object Text.UTF8Encoding($false)))
}
function Env-Ler($arq, $chave) {
    foreach ($l in (Ler-Linhas $arq)) {
        if ($l -match "^$chave=(.*)$") { return $Matches[1].Trim().Trim('"') }
    }
    return ''
}
function Env-Gravar($arq, $chave, $valor) {
    $linhas = [Collections.Generic.List[string]]::new()
    $achou = $false
    foreach ($l in (Ler-Linhas $arq)) {
        if ($l -match "^$chave=") { $linhas.Add("$chave=$valor"); $achou = $true } else { $linhas.Add($l) }
    }
    if (-not $achou) { $linhas.Add("$chave=$valor") }
    Gravar-Linhas $arq $linhas
}
function Env-Preparar($arq, $modelo) { # copia o modelo e acrescenta variáveis novas sem mexer nas existentes
    if (-not (Test-Path $arq)) {
        Gravar-Linhas $arq (Ler-Linhas $modelo)
        Ok "$($arq.Substring($Raiz.Length).TrimStart('\','/')) criado a partir do modelo"
        return
    }
    $existentes = Ler-Linhas $arq
    $novas = 0
    foreach ($l in (Ler-Linhas $modelo)) {
        if ($l -match '^([A-Z0-9_]+)=' -and -not ($existentes -match "^$($Matches[1])=")) { $existentes += $l; $novas++ }
    }
    Gravar-Linhas $arq $existentes
    Ok "$($arq.Substring($Raiz.Length).TrimStart('\','/')) mantido ($novas variáveis novas)"
}
# Uma PASTA no lugar do .env: o Docker a cria quando um contêiner sobe sem o arquivo existir (pasta do
# sistema apagada ou movida). A pasta é guardada (nunca apagada) e um .env válido dentro dela é aproveitado.
function Arquivo-Config($arq) {
    if (-not (Test-Path -LiteralPath $arq -PathType Container)) { return }
    $guardada = "$arq.pasta-criada-pelo-docker-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    try { Rename-Item -LiteralPath $arq -NewName (Split-Path $guardada -Leaf) }
    catch { Falha "$arq é uma PASTA (criada pelo Docker) e não pôde ser renomeada. Feche o Docker Desktop e rode de novo." }
    Aviso "$arq era uma PASTA, não um arquivo (o Docker cria a pasta quando o contêiner sobe sem o arquivo)."
    Aviso "  Ela foi guardada em $guardada (nada foi apagado)."
    foreach ($c in @((Join-Path $guardada '.env'), (Join-Path $guardada '.env.example'))) {
        if ((Test-Path -LiteralPath $c -PathType Leaf) -and ((Ler-Linhas $c) -match '^[A-Z0-9_]+=')) {
            Copy-Item -LiteralPath $c $arq; Ok 'Configuração aproveitada de dentro da pasta'; return
        }
    }
}
# Valor de uma variável de ambiente de um contêiner que já existe (instalação anterior)
function Env-Do-Conteiner($nome, $var) {
    $ErrorActionPreference = 'Continue' # erros do docker viram texto analisado aqui, não exceção
    $linhas = & docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' $nome 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $linhas) { return '' }
    foreach ($l in $linhas) { if ($l -like "$var=*") { return $l.Substring($var.Length + 1) } }
    return ''
}
# .env novo com contêineres antigos: usa as mesmas senhas (o volume do banco só aceita a senha antiga)
function Recuperar-Credenciais {
    $n = 0
    $mapa = @{ 'DB_PASSWORD' = @('omniflow-mysql', 'MYSQL_PASSWORD'); 'DB_ROOT_PASSWORD' = @('omniflow-mysql', 'MYSQL_ROOT_PASSWORD');
               'APP_KEY' = @('omniflow-app', 'APP_KEY'); 'OMNIFLOW_UPDATE_TOKEN' = @('omniflow-app', 'OMNIFLOW_UPDATE_TOKEN') }
    foreach ($k in $mapa.Keys) {
        if (Env-Ler $OmniEnv $k) { continue }
        $v = Env-Do-Conteiner $mapa[$k][0] $mapa[$k][1]
        if ($v) { Env-Gravar $OmniEnv $k $v; $n++ }
    }
    $evo = if (Env-Ler $EvoEnv 'EVOLUTION_GO_CONTAINER') { Env-Ler $EvoEnv 'EVOLUTION_GO_CONTAINER' } else { 'omniflow-evolution-go' }
    if (-not (Env-Ler $EvoEnv 'POSTGRES_PASSWORD')) { $v = Env-Do-Conteiner "$evo-postgres" 'POSTGRES_PASSWORD'; if ($v) { Env-Gravar $EvoEnv 'POSTGRES_PASSWORD' $v; $n++ } }
    if (-not (Env-Ler $EvoEnv 'GLOBAL_API_KEY')) { $v = Env-Do-Conteiner $evo 'GLOBAL_API_KEY'; if ($v) { Env-Gravar $EvoEnv 'GLOBAL_API_KEY' $v; $n++ } }
    if ($n -gt 0) { Ok "$n credencial(is) recuperada(s) dos contêineres que já existiam (mesmas senhas dos bancos)" }
}
# Espera o contêiner ficar saudável: 0 pronto, 1 tempo esgotado, 2 parado ou reiniciando em laço
function Esperar-Saudavel($nome, $segundos) {
    $ErrorActionPreference = 'Continue' # erros do docker viram texto analisado aqui, não exceção
    $inicio = Get-Date; $reinicios = 0
    while ($true) {
        $estado = (& docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $nome 2>$null)
        if ((& docker inspect --format '{{.State.Restarting}}' $nome 2>$null) -eq 'true') { $reinicios++; if ($reinicios -ge 6) { return 2 } }
        if ($estado -eq 'healthy') { return 0 }
        if ($estado -in @('exited', 'dead') -or -not $estado) { return 2 }
        if (((Get-Date) - $inicio).TotalSeconds -gt $segundos) { return 1 }
        Start-Sleep -Seconds 3
    }
}
# Roda um comando no contêiner com a senha pela entrada padrão (não aparece na lista de processos)
function Exec-Com-Senha($conteiner, $senha, $script) {
    $ErrorActionPreference = 'Continue' # erros do docker viram texto analisado aqui, não exceção
    $saida = ($senha | & docker exec -i $conteiner sh -c $script 2>&1) -join "`n"
    return $saida
}
# MySQL: o volume antigo pode ter outra senha. 0 ok · 1 senha recusada · 2 sem resposta
function MySQL-Testar($usuario, $senha) {
    $s = Exec-Com-Senha 'omniflow-mysql' $senha "IFS= read -r MYSQL_PWD; export MYSQL_PWD; mysql -h 127.0.0.1 -u '$usuario' -N -e 'select 1' 2>&1"
    if ($s -match '(^|\n)1\s*$') { return 0 }
    if ($s -match 'Access denied') { return 1 }
    return 2
}
function MySQL-Sincronizar {
    $u = if (Env-Ler $OmniEnv 'DB_USERNAME') { Env-Ler $OmniEnv 'DB_USERNAME' } else { 'omniflow' }
    $senha = Env-Ler $OmniEnv 'DB_PASSWORD'; $root = Env-Ler $OmniEnv 'DB_ROOT_PASSWORD'
    if ((MySQL-Testar $u $senha) -eq 0) { Ok 'MySQL aceita a senha do .env'; return }
    if ((MySQL-Testar 'root' $root) -eq 0) {
        $sql = "ALTER USER '$u'@'%' IDENTIFIED BY '$($senha.Replace("'", "''"))'; FLUSH PRIVILEGES;"
        $null = Exec-Com-Senha 'omniflow-mysql' "$root`n$sql" "IFS= read -r MYSQL_PWD; export MYSQL_PWD; mysql -h 127.0.0.1 -u root 2>&1"
        if ((MySQL-Testar $u $senha) -eq 0) { Ok 'Senha do usuário do MySQL sincronizada com o .env (dados mantidos)'; return }
    }
    Write-Host ''
    Write-Host 'ERRO: o banco MySQL existente não aceita as senhas do .env.' -ForegroundColor Red
    Write-Host '  Causa identificada: o volume do banco foi criado por uma instalação anterior, com outra senha.'
    Write-Host '  Ação recomendada: coloque em DB_PASSWORD e DB_ROOT_PASSWORD do .env as senhas da instalação'
    Write-Host '  anterior (arquivo omniflow-credenciais.txt na sua pasta de usuário ou cópia do .env antigo) e rode de novo.'
    Write-Host '  Os dados existentes foram preservados.'
    exit 1
}
# PostgreSQL da Evolution Go: testa a senha pela rede do contêiner (o acesso local é liberado sem senha)
# e, se o volume for de outra instalação, troca a senha pelo acesso local, sem apagar dados.
function Postgres-Sincronizar($pg) {
    $ErrorActionPreference = 'Continue' # erros do docker viram texto analisado aqui, não exceção
    $u = if (Env-Ler $EvoEnv 'POSTGRES_USER') { Env-Ler $EvoEnv 'POSTGRES_USER' } else { 'evolution' }
    $senha = Env-Ler $EvoEnv 'POSTGRES_PASSWORD'
    $teste = "IFS= read -r PGPASSWORD; export PGPASSWORD; ip=`$(hostname -i | cut -d' ' -f1); psql -h `"`$ip`" -U '$u' -d postgres -tAc 'select 1' 2>&1"
    $s = Exec-Com-Senha $pg $senha $teste
    if ($s -notmatch '(^|\n)1\s*$') {
        if ($s -match 'password authentication failed|28P01') {
            $sql = "ALTER ROLE `"$u`" WITH PASSWORD '$($senha.Replace("'", "''"))';"
            $null = ($sql | & docker exec -i $pg psql -U $u -d postgres 2>&1)
            $s = Exec-Com-Senha $pg $senha $teste
            if ($s -notmatch '(^|\n)1\s*$') { Aviso 'O PostgreSQL da Evolution Go não aceitou a senha do .env. O OmniFlow continua; a Evolution Go fica parada.'; return $false }
            Ok 'Senha do PostgreSQL da Evolution Go sincronizada com o .env (dados mantidos)'
        } else { Aviso "PostgreSQL da Evolution Go sem resposta: $s"; return $false }
    } else { Ok 'PostgreSQL aceita a senha do .env' }
    foreach ($db in @('evogo_auth', 'evogo_users')) {
        $tem = (& docker exec $pg psql -U $u -d postgres -tAc "select 1 from pg_database where datname='$db'" 2>$null)
        if ($tem -ne '1') { $null = (& docker exec $pg psql -U $u -d postgres -c "create database $db" 2>&1) }
    }
    return $true
}
function Segredo($bytes) {
    $b = New-Object byte[] $bytes
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    return (($b | ForEach-Object { $_.ToString('x2') }) -join '')
}
function Chave-App {
    $b = New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    return 'base64:' + [Convert]::ToBase64String($b)
}
function Perguntar($var, $texto, $padrao) {
    $atual = [Environment]::GetEnvironmentVariable($var)
    if ($atual) { return $atual }
    if ($Sim) { return $padrao }
    $sufixo = ''
    if ($padrao) { $sufixo = " [$padrao]" }
    $r = Read-Host "  $texto$sufixo"
    if ([string]::IsNullOrWhiteSpace($r)) { return $padrao }
    return $r.Trim()
}
function Tem-Admin {
    $codigo = Artisan 'omniflow:admin' '--check' 2>$null
    return ($codigo -eq 0)
}
function Porta-Ocupada($p) {
    $c = New-Object Net.Sockets.TcpClient
    try { $c.Connect('127.0.0.1', [int]$p); return $true } catch { return $false } finally { $c.Close() }
}

# docker compose com os dois .env (o mesmo que o instalar.sh usa)
function Compose {
    $argumentos = @('compose', '--project-directory', $Raiz, '--env-file', $OmniEnv, '--env-file', $EvoEnv, '-f', (Join-Path $Raiz 'docker-compose.yml')) + $args
    & docker @argumentos
    if ($LASTEXITCODE -ne 0) { throw "docker $($args -join ' ') falhou (código $LASTEXITCODE)" }
}
function Artisan {
    $argumentos = @('compose', '--project-directory', $Raiz, '--env-file', $OmniEnv, '--env-file', $EvoEnv, '-f', (Join-Path $Raiz 'docker-compose.yml'),
        'exec', '-T', '-u', 'www-data', 'omniflow', 'php', 'artisan') + $args
    & docker @argumentos | Out-Host
    return $LASTEXITCODE
}

Titulo 'OmniFlow - instalação completa no Windows (Docker Desktop)'

# --- 0. Arquivos: a opção 1 monta a imagem a partir do código (o omniflow.zip não serve aqui) -------
$faltam = @('Dockerfile', 'docker\entrypoint.sh', 'docker\apache.conf', 'docker\php.ini', 'package.json', 'src',
    'docker-compose.yml', 'infra\evolution-go\docker-compose.yml', 'infra\evolution-go\.env.example',
    'infra\omniflow-engine\Dockerfile') |
    Where-Object { -not (Test-Path (Join-Path $Raiz $_)) }
if ($faltam) {
    Falha ("Faltam arquivos do código: $($faltam -join ', '). A opção 1 precisa do código completo: no GitHub, botão verde " +
        "Code > Download ZIP (o omniflow.zip da aba Releases é para a opção 2). Extraia e rode o instalar-windows.bat dessa pasta.")
}

# --- 1. Docker ----------------------------------------------------------------------------------
Passo 'Conferindo o Docker Desktop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Falha 'Docker não encontrado. Instale o Docker Desktop (https://www.docker.com/products/docker-desktop), abra-o uma vez e rode de novo.'
}
& docker compose version *> $null
if ($LASTEXITCODE -ne 0) { Falha 'O Docker Compose não está disponível. Atualize o Docker Desktop.' }
$erroDocker = (& docker info 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0 -and $erroDocker -match 'denied|negado') {
    Falha ("Seu usuário do Windows não tem permissão para usar o Docker Desktop. Abra o PowerShell como administrador e rode: " +
        "net localgroup docker-users `"$env:USERNAME`" /add  ; depois saia e entre de novo no Windows e rode o instalador outra vez.")
}
if ($LASTEXITCODE -ne 0) {
    Aviso 'O Docker Desktop não está ligado. Tentando abrir...'
    $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if ($env:ProgramFiles -and (Test-Path $exe)) { Start-Process $exe | Out-Null }
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 3
        & docker info *> $null
        if ($LASTEXITCODE -eq 0) { break }
    }
    if ($LASTEXITCODE -ne 0) { Falha 'O Docker Desktop não respondeu. Abra-o, espere ficar "Engine running" (verde) e rode de novo.' }
}
Ok "Docker $(& docker version --format '{{.Server.Version}}') ligado"

# --- 2. Perguntas -------------------------------------------------------------------------------
$instalado = $false
if ((Env-Ler $OmniEnv 'OMNIFLOW_INSTALL_MODE') -eq 'docker' -and (Test-Path $EvoEnv)) {
    & docker inspect omniflow-app *> $null
    if ($LASTEXITCODE -eq 0 -and (Tem-Admin)) { $instalado = $true }
}
$portaAtual = Env-Ler $OmniEnv 'APP_PORT'
if (-not $portaAtual -or $portaAtual -eq '80') { $portaAtual = '8080' }
$porta = Perguntar 'PORTA' 'Porta do sistema no navegador' $portaAtual
$empresa = ''; $nome = ''; $email = ''; $senha = ''; $senhaGerada = $false; $evoEmail = ''
if (-not $instalado) {
    Write-Host ''
    Write-Host '  Responda e aperte Enter (Enter sozinho usa o valor entre colchetes).'
    $empresa = (Perguntar 'EMPRESA' 'Nome da empresa/sistema' 'OmniFlow') -replace '["`$\\]', ''
    $nome = Perguntar 'ADMIN_NOME' 'Seu nome (super administrador)' 'Administrador'
    $email = Perguntar 'ADMIN_EMAIL' 'Seu e-mail (login do sistema)' 'admin@omniflow.local'
    if ($email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { Falha "E-mail inválido: $email" }
    $senha = $env:ADMIN_SENHA
    if (-not $senha -and -not $Sim) {
        $seg = Read-Host '  Senha de acesso (mínimo 8 caracteres; Enter gera uma forte)' -AsSecureString
        $senha = (New-Object Net.NetworkCredential('', $seg)).Password
    }
    if (-not $senha) { $senha = (Segredo 6) + 'Of!'; $senhaGerada = $true }
    if ($senha.Length -lt 8) { Falha 'A senha precisa ter pelo menos 8 caracteres.' }
    $evoEmail = Perguntar 'EVOLUTION_EMAIL' 'E-mail da licença da Evolution Go (Enter para ativar depois no painel)' ''
}
$url = "http://localhost:$porta"
if ($porta -eq '80') { $url = 'http://localhost' }

# --- 3. Configuração ----------------------------------------------------------------------------
Passo 'Preparando a configuração (.env)'
Arquivo-Config $OmniEnv
Arquivo-Config $EvoEnv
$envNovo = -not (Test-Path -LiteralPath $OmniEnv) -or -not (Test-Path -LiteralPath $EvoEnv)
Env-Preparar $OmniEnv (Join-Path $Raiz '.env.example')
Env-Preparar $EvoEnv (Join-Path $Raiz 'infra/evolution-go/.env.example')
if ($envNovo) { Recuperar-Credenciais }
Env-Gravar $OmniEnv 'OMNIFLOW_INSTALL_MODE' 'docker'
Env-Gravar $OmniEnv 'OMNIFLOW_LOCAL' '1'
Env-Gravar $OmniEnv 'APP_URL' $url
Env-Gravar $OmniEnv 'APP_ENV' 'production'
Env-Gravar $OmniEnv 'APP_DEBUG' 'false'
if ($empresa) { Env-Gravar $OmniEnv 'APP_NAME' "`"$empresa`"" }
if (-not (Env-Ler $OmniEnv 'APP_KEY')) { Env-Gravar $OmniEnv 'APP_KEY' (Chave-App) }
if (-not (Env-Ler $OmniEnv 'DB_PASSWORD')) { Env-Gravar $OmniEnv 'DB_PASSWORD' (Segredo 20) }
if (-not (Env-Ler $OmniEnv 'DB_ROOT_PASSWORD')) { Env-Gravar $OmniEnv 'DB_ROOT_PASSWORD' (Segredo 20) }
Env-Gravar $OmniEnv 'SESSION_SECURE_COOKIE' ''
Env-Gravar $OmniEnv 'QUEUE_CONNECTION' 'database'
Env-Gravar $OmniEnv 'QUEUE_WORKER_DAEMON' 'true'
Env-Gravar $OmniEnv 'COMPOSE_PROFILES' ''
Env-Gravar $OmniEnv 'APP_BIND' '0.0.0.0'
Env-Gravar $OmniEnv 'APP_PORT' $porta
Env-Gravar $OmniEnv 'DB_HOST' 'mysql'
Env-Gravar $OmniEnv 'EVOLUTION_GO_URL' 'http://evolution-go:4000'
Env-Gravar $OmniEnv 'EVOLUTION_GO_WEBHOOK_BASE_URL' 'http://omniflow'
Env-Gravar $OmniEnv 'EVOLUTION_GO_ENABLED' 'true'
if (-not (Env-Ler $EvoEnv 'GLOBAL_API_KEY')) { Env-Gravar $EvoEnv 'GLOBAL_API_KEY' (Segredo 32) }
if (-not (Env-Ler $EvoEnv 'POSTGRES_PASSWORD')) { Env-Gravar $EvoEnv 'POSTGRES_PASSWORD' (Segredo 24) }
if (-not (Env-Ler $EvoEnv 'EVOLUTION_GO_VERSION')) {
    Env-Gravar $EvoEnv 'EVOLUTION_GO_VERSION' ([IO.File]::ReadAllText((Join-Path $Raiz 'infra/evolution-go/VERSION')).Trim())
}
if ($evoEmail) { Env-Gravar $EvoEnv 'EVOLUTION_OPERATOR_EMAIL' $evoEmail }
# Volumes do Docker: pastas do Windows quebram as permissões do PostgreSQL
Env-Gravar $EvoEnv 'EVOLUTION_GO_VOLUME_SESSOES' 'evolution-go-sessoes'
Env-Gravar $EvoEnv 'EVOLUTION_GO_VOLUME_LOGS' 'evolution-go-logs'
Env-Gravar $EvoEnv 'EVOLUTION_GO_VOLUME_POSTGRES' 'evolution-go-postgres'
Env-Gravar $OmniEnv 'EVOLUTION_GO_API_KEY' (Env-Ler $EvoEnv 'GLOBAL_API_KEY')
Ok 'Chaves e senhas geradas (GLOBAL_API_KEY igual nos dois .env)'

$nossos = (& docker ps --filter 'label=com.docker.compose.project=omniflow' --format '{{.Names}}') -join ' '
if ((Porta-Ocupada $porta) -and ($nossos -notmatch 'omniflow-app')) {
    Falha "A porta $porta está em uso por outro programa. Rode de novo e escolha outra (ex.: 8081)."
}
if ((Porta-Ocupada 4000) -and ($nossos -notmatch 'omniflow-evolution-go')) {
    Falha 'A porta 4000 (Evolution Go) está em uso por outro programa. Feche-o e rode de novo.'
}

# --- 4. Contêineres -----------------------------------------------------------------------------
try {
    Compose config -q
    $tag = Env-Ler $OmniEnv 'OMNIFLOW_TAG'
    if (-not $tag -or $tag -eq 'local') {
        Passo 'Montando a imagem do OmniFlow (na primeira vez leva de 5 a 15 minutos)'
        Compose build --pull omniflow
    }
    Passo 'Baixando MySQL, Evolution Go e PostgreSQL'
    Compose pull --quiet mysql evolution-go postgres
} catch { Falha $_.Exception.Message }

# Sobe em ordem: banco do OmniFlow (essencial) -> PostgreSQL e Evolution Go (opcionais) -> OmniFlow
Passo 'Subindo o MySQL'
Compose up -d --no-deps mysql
if ((Esperar-Saudavel 'omniflow-mysql' 180) -ne 0) {
    & docker logs --tail 40 omniflow-mysql
    Falha 'O MySQL não ficou pronto (veja os registros acima). Os dados existentes foram preservados.'
}
MySQL-Sincronizar
$evoNome = if (Env-Ler $EvoEnv 'EVOLUTION_GO_CONTAINER') { Env-Ler $EvoEnv 'EVOLUTION_GO_CONTAINER' } else { 'omniflow-evolution-go' }
$pgOk = $false
Passo 'Subindo o PostgreSQL da Evolution Go'
try {
    Compose up -d --no-deps postgres
    if ((Esperar-Saudavel "$evoNome-postgres" 180) -eq 0) { $pgOk = Postgres-Sincronizar "$evoNome-postgres" }
    else { Aviso 'O PostgreSQL da Evolution Go não ficou pronto. O OmniFlow continua sem a Evolution Go.' }
} catch { Aviso "PostgreSQL da Evolution Go: $($_.Exception.Message)" }
if ($pgOk) {
    Passo 'Subindo a Evolution Go'
    try { Compose up -d --no-deps evolution-go } catch { Aviso "Evolution Go: $($_.Exception.Message)" }
}
Passo 'Subindo o OmniFlow, a fila e o agendador'
try {
    $servicos = @('omniflow') + @((Compose config --services) | Where-Object { $_ -in @('worker', 'scheduler') })
    Compose up -d --no-deps @servicos
} catch { Falha $_.Exception.Message }

Passo 'Esperando o OmniFlow ficar pronto (migrações e caches)'
$inicio = Get-Date
while ($true) {
    $estado = (& docker inspect --format '{{.State.Health.Status}}' omniflow-app 2>$null)
    if ($estado -eq 'healthy') { break }
    if (((Get-Date) - $inicio).TotalSeconds -gt 600) {
        & docker compose --project-directory $Raiz --env-file $OmniEnv --env-file $EvoEnv logs --tail 60 omniflow mysql
        Falha 'O OmniFlow não ficou pronto em 10 minutos. Veja os registros acima.'
    }
    Start-Sleep -Seconds 5
}
Ok 'OmniFlow online'
$evoOk = $false
for ($i = 0; $i -lt 60; $i++) {
    try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 'http://127.0.0.1:4000/server/ok').StatusCode -eq 200) { $evoOk = $true; break } } catch { }
    Start-Sleep -Seconds 3
}
if ($evoOk) { Ok 'Evolution Go online' } else { Aviso 'A Evolution Go ainda está iniciando (veja no Docker Desktop › Containers).' }

Passo 'Super administrador'
$criado = $false
if (Tem-Admin) {
    Ok 'Super administrador já cadastrado (mantido)'
} else {
    if ((Artisan 'omniflow:admin' $email "--password=$senha" "--name=$nome") -ne 0) { Falha 'Não foi possível criar o super administrador.' }
    $criado = $true
}
Passo 'Ligando a Evolution Go ao sistema'
if ((Artisan 'evolution-go:provision') -ne 0) { Aviso 'Ative a licença no painel: o restante termina sozinho em até 5 minutos.' }

# --- 5. Resumo ----------------------------------------------------------------------------------
$casa = $env:USERPROFILE
if (-not $casa) { $casa = $HOME }
$cred = Join-Path $casa 'omniflow-credenciais.txt'
$evoUrl = "http://localhost:$(if (Env-Ler $EvoEnv 'EVOLUTION_GO_PORT') { Env-Ler $EvoEnv 'EVOLUTION_GO_PORT' } else { '4000' })"
Env-Gravar $OmniEnv 'EVOLUTION_GO_PUBLIC_URL' $evoUrl
if ($criado) {
    $txt = @(
        "OmniFlow - instalado em $(Get-Date -Format 'dd/MM/yyyy HH:mm') (Docker Desktop)",
        "Endereço: $url", "Login: $email", "Senha: $senha", "Pasta: $Raiz",
        "Evolution Go: $evoUrl/manager", "Chave da Evolution (GLOBAL_API_KEY): $(Env-Ler $EvoEnv 'GLOBAL_API_KEY')"
    )
    Gravar-Linhas $cred $txt
}

Titulo 'OmniFlow instalado'
Write-Host "  Endereço ........... $url"
if ($criado) {
    Write-Host "  Login .............. $email"
    if ($senhaGerada) { Write-Host "  Senha .............. $senha  (gerada agora: anote)" } else { Write-Host '  Senha .............. a que você digitou' }
    Write-Host "  Guardado em ........ $cred"
}
Write-Host "  Evolution Go ....... $evoUrl/manager (chave GLOBAL_API_KEY em $cred)"
Write-Host '  Parar / ligar ...... Docker Desktop › Containers › omniflow (botões Stop / Start)'
Write-Host '  Atualizar .......... rode o instalar-windows.bat de novo depois de baixar a versão nova'
Write-Host ''
Write-Host '  Próximos passos:'
Write-Host "    1. Entre em $url com o login acima."
Write-Host '    2. Menu Sistema › Evolution Go › Ativar licença (uma vez).'
Write-Host '    3. Canais › WhatsApp (Evolution Go) › ler o QR Code com o celular.'
Write-Host ''
if ($env:OS -eq 'Windows_NT') { Start-Process $url }
