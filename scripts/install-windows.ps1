# ============================================================================
# OmniFlow Connect Pay - Windows Setup Script v9.6.0
# Copyright 2024-2026 - Todos os direitos reservados
# ============================================================================
#
# Uso: PowerShell -ExecutionPolicy Bypass -File install-windows.ps1
#
# Requisitos: Windows 10+ com PowerShell 5.1+
# ============================================================================

$VERSION = "9.6.0"
$APP_NAME = "OmniFlow Connect Pay"
$REPO_URL = "https://github.com/Edton180/omniflow-connect-pay.git"
$INSTALL_DIR = "$env:USERPROFILE\omniflow"

# ============================================================================
# FUNÇÕES DE OUTPUT
# ============================================================================

function Write-Banner {
    Clear-Host
    Write-Host ""
    Write-Host "  ╔══════════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
    Write-Host "  ║                                                                  ║" -ForegroundColor Cyan
    Write-Host "  ║          OmniFlow Connect Pay - Windows Setup v$VERSION           ║" -ForegroundColor Cyan
    Write-Host "  ║                                                                  ║" -ForegroundColor Cyan
    Write-Host "  ║   WhatsApp • Telegram • Instagram • Email • WebChat              ║" -ForegroundColor Cyan
    Write-Host "  ║                                                                  ║" -ForegroundColor Cyan
    Write-Host "  ╚══════════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
    Write-Host ""
}

function Write-Step { param($msg) Write-Host "  ▶ $msg" -ForegroundColor White }
function Write-OK { param($msg) Write-Host "  ✓ $msg" -ForegroundColor Green }
function Write-Err { param($msg) Write-Host "  ✗ $msg" -ForegroundColor Red }
function Write-Warn { param($msg) Write-Host "  ! $msg" -ForegroundColor Yellow }
function Write-Inf { param($msg) Write-Host "  ℹ $msg" -ForegroundColor Blue }

function Show-Donation {
    Write-Host ""
    Write-Host "  ╔══════════════════════════════════════════════════════════════════╗" -ForegroundColor Green
    Write-Host "  ║              💝 APOIE O PROJETO OMNIFLOW 💝                      ║" -ForegroundColor Green
    Write-Host "  ╠══════════════════════════════════════════════════════════════════╣" -ForegroundColor Green
    Write-Host "  ║  Chave PIX (CPF): 046.469.472-85                                ║" -ForegroundColor Green
    Write-Host "  ║  Qualquer valor ajuda a manter o projeto ativo!                  ║" -ForegroundColor Green
    Write-Host "  ╚══════════════════════════════════════════════════════════════════╝" -ForegroundColor Green
    Write-Host ""
}

function Show-NoSupport {
    Write-Host ""
    Write-Host "  ╔══════════════════════════════════════════════════════════════════╗" -ForegroundColor Yellow
    Write-Host "  ║              ⚠️  AVISO IMPORTANTE ⚠️                              ║" -ForegroundColor Yellow
    Write-Host "  ╠══════════════════════════════════════════════════════════════════╣" -ForegroundColor Yellow
    Write-Host "  ║  NÃO OFERECEMOS SUPORTE para instalação ou configuração.         ║" -ForegroundColor Yellow
    Write-Host "  ║  Use assistentes de IA (Gemini, Claude, ChatGPT) para ajuda.     ║" -ForegroundColor Yellow
    Write-Host "  ╚══════════════════════════════════════════════════════════════════╝" -ForegroundColor Yellow
    Write-Host ""
}

# ============================================================================
# VERIFICAÇÕES
# ============================================================================

function Test-Command { param($cmd) return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

function Check-Dependencies {
    Write-Step "Verificando dependências..."
    $missing = @()

    # Node.js
    if (Test-Command "node") {
        $nodeVersion = (node -v) -replace 'v', ''
        $major = [int]($nodeVersion.Split('.')[0])
        if ($major -ge 20) {
            Write-OK "Node.js: v$nodeVersion"
        } else {
            Write-Warn "Node.js v$nodeVersion encontrado (requer v20+)"
            $missing += "nodejs"
        }
    } else {
        Write-Err "Node.js não encontrado"
        $missing += "nodejs"
    }

    # npm
    if (Test-Command "npm") {
        Write-OK "npm: $(npm -v)"
    } else {
        Write-Err "npm não encontrado"
        $missing += "npm"
    }

    # Git
    if (Test-Command "git") {
        Write-OK "Git: $(git --version)"
    } else {
        Write-Err "Git não encontrado"
        $missing += "git"
    }

    # Docker Desktop (opcional)
    if (Test-Command "docker") {
        Write-OK "Docker: $(docker --version)"
    } else {
        Write-Inf "Docker Desktop não encontrado (opcional)"
    }

    return $missing
}

function Install-Dependencies {
    param($missing)

    if ($missing.Count -eq 0) {
        Write-OK "Todas as dependências estão instaladas"
        return
    }

    Write-Step "Instalando dependências faltantes..."

    # Tentar winget primeiro
    $hasWinget = Test-Command "winget"

    foreach ($dep in $missing) {
        switch ($dep) {
            "nodejs" {
                if ($hasWinget) {
                    Write-Inf "Instalando Node.js 20 via winget..."
                    winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements 2>$null
                } else {
                    Write-Warn "Instale Node.js 20 LTS manualmente: https://nodejs.org/"
                }
            }
            "git" {
                if ($hasWinget) {
                    Write-Inf "Instalando Git via winget..."
                    winget install Git.Git --accept-package-agreements --accept-source-agreements 2>$null
                } else {
                    Write-Warn "Instale Git manualmente: https://git-scm.com/"
                }
            }
        }
    }

    Write-Inf "Reinicie o terminal após instalar dependências."
}

# ============================================================================
# INSTALAÇÃO
# ============================================================================

function Install-OmniFlow {
    Write-Step "Configurando OmniFlow..."

    # Clonar ou atualizar
    if (Test-Path "$INSTALL_DIR\.git") {
        Write-Inf "Projeto existente encontrado. Atualizando..."
        Set-Location $INSTALL_DIR
        git pull origin main 2>$null
        if ($LASTEXITCODE -ne 0) { git pull origin master 2>$null }
        Write-OK "Projeto atualizado"
    } else {
        Write-Inf "Clonando repositório..."
        if (Test-Path $INSTALL_DIR) { Remove-Item $INSTALL_DIR -Recurse -Force 2>$null }
        git clone $REPO_URL $INSTALL_DIR
        if ($LASTEXITCODE -ne 0) {
            Write-Err "Falha ao clonar repositório"
            return $false
        }
        Set-Location $INSTALL_DIR
        Write-OK "Repositório clonado"
    }

    # Configurar .env
    if (!(Test-Path ".env") -and (Test-Path ".env.example")) {
        Copy-Item ".env.example" ".env"
        Write-OK "Arquivo .env criado a partir do exemplo"
    }

    # Instalar dependências
    Write-Step "Instalando dependências npm..."
    npm ci 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Warn "npm ci falhou, tentando npm install..."
        npm install
    }
    if ($LASTEXITCODE -eq 0) {
        Write-OK "Dependências instaladas"
    } else {
        Write-Err "Falha ao instalar dependências"
        return $false
    }

    return $true
}

function Start-DevServer {
    Write-Step "Iniciando servidor de desenvolvimento..."
    Write-Host ""
    Write-Host "  ╔══════════════════════════════════════════════════════════════════╗" -ForegroundColor Green
    Write-Host "  ║           ✓ INSTALAÇÃO CONCLUÍDA COM SUCESSO!                    ║" -ForegroundColor Green
    Write-Host "  ╠══════════════════════════════════════════════════════════════════╣" -ForegroundColor Green
    Write-Host "  ║                                                                  ║" -ForegroundColor Green
    Write-Host "  ║  Acesse: http://localhost:5173                                   ║" -ForegroundColor Green
    Write-Host "  ║                                                                  ║" -ForegroundColor Green
    Write-Host "  ║  Comandos:                                                       ║" -ForegroundColor Green
    Write-Host "  ║  • npm run dev     - Iniciar servidor                            ║" -ForegroundColor Green
    Write-Host "  ║  • npm run build   - Build para produção                         ║" -ForegroundColor Green
    Write-Host "  ║  • npm run preview - Preview do build                            ║" -ForegroundColor Green
    Write-Host "  ║                                                                  ║" -ForegroundColor Green
    Write-Host "  ║  Diretório: $INSTALL_DIR" -ForegroundColor Green
    Write-Host "  ║                                                                  ║" -ForegroundColor Green
    Write-Host "  ╚══════════════════════════════════════════════════════════════════╝" -ForegroundColor Green
    Write-Host ""

    $startNow = Read-Host "  Iniciar servidor agora? (S/n)"
    if ($startNow -ne "n" -and $startNow -ne "N") {
        Set-Location $INSTALL_DIR
        npm run dev
    }
}

# ============================================================================
# MENU PRINCIPAL
# ============================================================================

function Show-Menu {
    Write-Host "  ╔══════════════════════════════════════════════════════════════════╗" -ForegroundColor White
    Write-Host "  ║                    MENU DE INSTALAÇÃO (Windows)                   ║" -ForegroundColor White
    Write-Host "  ╠══════════════════════════════════════════════════════════════════╣" -ForegroundColor White
    Write-Host "  ║                                                                  ║" -ForegroundColor White
    Write-Host "  ║  1) Instalação Completa (Desenvolvimento)                        ║" -ForegroundColor White
    Write-Host "  ║     Clonar, instalar dependências e iniciar servidor             ║" -ForegroundColor White
    Write-Host "  ║                                                                  ║" -ForegroundColor White
    Write-Host "  ║  2) Apenas Verificar Dependências                                ║" -ForegroundColor White
    Write-Host "  ║     Checar Node.js, npm, Git e Docker                            ║" -ForegroundColor White
    Write-Host "  ║                                                                  ║" -ForegroundColor White
    Write-Host "  ║  3) Instalar Dependências Faltantes (via winget)                 ║" -ForegroundColor White
    Write-Host "  ║     Instalar automaticamente Node.js 20, Git                     ║" -ForegroundColor White
    Write-Host "  ║                                                                  ║" -ForegroundColor White
    Write-Host "  ║  4) Abrir Projeto Existente                                      ║" -ForegroundColor White
    Write-Host "  ║     Navegar para o diretório e iniciar npm run dev               ║" -ForegroundColor White
    Write-Host "  ║                                                                  ║" -ForegroundColor White
    Write-Host "  ║  0) Sair                                                         ║" -ForegroundColor White
    Write-Host "  ║                                                                  ║" -ForegroundColor White
    Write-Host "  ╚══════════════════════════════════════════════════════════════════╝" -ForegroundColor White
    Write-Host ""
}

# ============================================================================
# EXECUÇÃO PRINCIPAL
# ============================================================================

Write-Banner
Show-NoSupport
Show-Donation
Start-Sleep -Seconds 2

while ($true) {
    Write-Banner
    Show-Menu
    $choice = Read-Host "  Escolha uma opção [0-4]"

    switch ($choice) {
        "1" {
            $missing = Check-Dependencies
            if ($missing.Count -gt 0) {
                Write-Warn "Dependências faltantes encontradas."
                $install = Read-Host "  Instalar automaticamente? (S/n)"
                if ($install -ne "n") { Install-Dependencies $missing }
                $missing2 = Check-Dependencies
                if ($missing2.Count -gt 0) {
                    Write-Err "Instale as dependências e reinicie o terminal."
                    Read-Host "  Pressione ENTER para continuar"
                    continue
                }
            }
            if (Install-OmniFlow) { Start-DevServer }
            break
        }
        "2" {
            Check-Dependencies | Out-Null
            Read-Host "  Pressione ENTER para continuar"
        }
        "3" {
            $missing = Check-Dependencies
            Install-Dependencies $missing
            Read-Host "  Pressione ENTER para continuar"
        }
        "4" {
            if (Test-Path $INSTALL_DIR) {
                Set-Location $INSTALL_DIR
                Write-OK "Diretório: $INSTALL_DIR"
                npm run dev
            } else {
                Write-Err "Projeto não encontrado em $INSTALL_DIR"
                Write-Inf "Execute a opção 1 primeiro."
            }
            break
        }
        "0" {
            Write-Inf "Saindo..."
            Show-Donation
            exit 0
        }
        default {
            Write-Err "Opção inválida: $choice"
            Start-Sleep -Seconds 1
        }
    }
}
