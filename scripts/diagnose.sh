#!/bin/bash

# ╔══════════════════════════════════════════════════════════════════════════════╗
# ║                    OmniFlow Diagnostic Script v8.3.0                         ║
# ║              Verifica problemas comuns de instalação                         ║
# ╚══════════════════════════════════════════════════════════════════════════════╝
#
# NAO usar set -e - tratamento de erro manual para maior controle
#
# Autor: Edton180
# Copyright: 2024-2026 OmniFlow
# Licença: MIT
#

# Reset de cores
tput init 2>/dev/null || true

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
WHITE='\033[1;37m'
NC='\033[0m'

# Variáveis
VERSION="8.3.0"
PIX_KEY="04646947285"
APP_DIR="/opt/omniflow"
NODE_VERSION_REQUIRED="20"

echo ""
echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════════════${NC}"
echo -e "${CYAN}                    OmniFlow - Diagnóstico do Sistema v$VERSION${NC}"
echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════════════${NC}"
echo ""

# Contadores
ERRORS=0
WARNINGS=0

pass() {
    echo -e "${GREEN}✓ $1${NC}"
}

fail() {
    echo -e "${RED}✗ $1${NC}"
    ((ERRORS++))
}

warn() {
    echo -e "${YELLOW}⚠ $1${NC}"
    ((WARNINGS++))
}

info() {
    echo -e "${BLUE}ℹ $1${NC}"
}

section() {
    echo ""
    echo -e "${CYAN}▶ $1${NC}"
    echo ""
}

# ========================================
# 1. Verificações do Sistema
# ========================================

section "1. Verificando Terminal e Interatividade"

# Verificar reboot pendente
if [ -f /var/run/reboot-required ]; then
    fail "Sistema precisa reiniciar - execute: sudo reboot"
else
    pass "Nenhum reboot pendente"
fi

# TTY
if [ -t 0 ]; then
    pass "TTY disponível (entrada interativa)"
else
    warn "TTY não disponível - scripts interativos podem falhar"
    info "Execute o script diretamente, não via pipe"
fi

# Bash version
BASH_VERSION_NUM=$(echo "$BASH_VERSION" | cut -d'.' -f1)
if [[ "$BASH_VERSION_NUM" -ge 4 ]]; then
    pass "Bash versão: $BASH_VERSION"
else
    warn "Bash antigo: $BASH_VERSION (recomendado 4+)"
fi

# Read command test
echo -n "Testando comando read... "
TEST_VAR=""
echo "test" | { read -r TEST_VAR; echo "$TEST_VAR"; } > /dev/null 2>&1
if [[ $? -eq 0 ]]; then
    pass "Comando read funcionando"
else
    fail "Comando read com problemas"
fi

# ========================================
# 2. Sistema Operacional
# ========================================

section "2. Verificando Sistema Operacional"

# OS Detection
if [[ -f /etc/os-release ]]; then
    . /etc/os-release
    pass "Sistema: $ID $VERSION_ID"
    
    case "$ID" in
        ubuntu|debian|centos|rhel|fedora|almalinux|rocky)
            pass "Sistema operacional suportado"
            ;;
        *)
            warn "Sistema pode não ser totalmente suportado: $ID"
            ;;
    esac
else
    fail "Não foi possível detectar o sistema operacional"
fi

# Architecture
ARCH=$(uname -m)
if [[ "$ARCH" == "x86_64" ]] || [[ "$ARCH" == "aarch64" ]]; then
    pass "Arquitetura: $ARCH"
else
    warn "Arquitetura pode ter problemas: $ARCH"
fi

# ========================================
# 3. Recursos do Sistema
# ========================================

section "3. Verificando Recursos do Sistema"

# RAM
TOTAL_RAM=$(free -m 2>/dev/null | awk '/^Mem:/{print $2}' || echo "0")
if [[ "$TOTAL_RAM" -ge 4096 ]]; then
    pass "RAM: ${TOTAL_RAM}MB (recomendado)"
elif [[ "$TOTAL_RAM" -ge 2048 ]]; then
    warn "RAM: ${TOTAL_RAM}MB (mínimo, recomendado 4GB+)"
else
    fail "RAM insuficiente: ${TOTAL_RAM}MB (mínimo 2GB)"
fi

# Disk
FREE_DISK=$(df -BG / 2>/dev/null | awk 'NR==2 {print $4}' | tr -d 'G' || echo "0")
if [[ "$FREE_DISK" -ge 20 ]]; then
    pass "Disco livre: ${FREE_DISK}GB (mínimo 20GB)"
elif [[ "$FREE_DISK" -ge 10 ]]; then
    warn "Disco: ${FREE_DISK}GB (pode ser insuficiente, recomendado 20GB)"
else
    fail "Espaço em disco insuficiente: ${FREE_DISK}GB (mínimo 20GB)"
fi

# CPU
CPU_CORES=$(nproc 2>/dev/null || echo "1")
if [[ "$CPU_CORES" -ge 2 ]]; then
    pass "CPUs: $CPU_CORES"
else
    warn "CPUs: $CPU_CORES (recomendado 2+)"
fi

# ========================================
# 4. Conectividade de Rede
# ========================================

section "4. Verificando Conectividade de Rede"

# Internet
if ping -c 1 -W 3 8.8.8.8 &> /dev/null; then
    pass "Conectividade com internet"
else
    fail "Sem conectividade com internet"
fi

# DNS
if ping -c 1 -W 3 google.com &> /dev/null; then
    pass "Resolução DNS funcionando"
else
    warn "Possível problema com DNS"
fi

# Portas comuns
for PORT in 80 443 22; do
    if ss -tuln 2>/dev/null | grep -q ":$PORT "; then
        info "Porta $PORT está em uso"
    fi
done

# ========================================
# 5. Software Instalado
# ========================================

section "5. Verificando Software Instalado"

# Docker
if command -v docker &> /dev/null; then
    DOCKER_VERSION=$(docker --version 2>/dev/null | cut -d',' -f1)
    pass "Docker: $DOCKER_VERSION"
    
    # Docker daemon
    if docker info &> /dev/null; then
        pass "Docker daemon rodando"
    else
        fail "Docker daemon não está rodando"
    fi
else
    warn "Docker não instalado"
fi

# Docker Compose
if command -v docker-compose &> /dev/null; then
    pass "Docker Compose: $(docker-compose --version 2>/dev/null | cut -d',' -f1)"
elif docker compose version &> /dev/null; then
    pass "Docker Compose (plugin): $(docker compose version 2>/dev/null)"
else
    warn "Docker Compose não instalado"
fi

# Node.js
if command -v node &> /dev/null; then
    NODE_VERSION=$(node -v)
    NODE_MAJOR=$(echo "$NODE_VERSION" | cut -d'v' -f2 | cut -d'.' -f1)
    if [[ "$NODE_MAJOR" -ge 20 ]]; then
        pass "Node.js: $NODE_VERSION (recomendado)"
    elif [[ "$NODE_MAJOR" -ge 18 ]]; then
        warn "Node.js: $NODE_VERSION (recomendado v20+)"
    else
        fail "Node.js desatualizado: $NODE_VERSION (mínimo v18, recomendado v20)"
    fi
else
    info "Node.js não instalado"
fi

# NPM
if command -v npm &> /dev/null; then
    pass "NPM: $(npm -v)"
else
    info "NPM não instalado"
fi

# PM2
if command -v pm2 &> /dev/null; then
    pass "PM2: $(pm2 -v 2>/dev/null)"
    
    # Verificar processos PM2
    PM2_PROCS=$(pm2 list 2>/dev/null | grep -c "online" || echo "0")
    if [[ "$PM2_PROCS" -gt 0 ]]; then
        pass "PM2: $PM2_PROCS processo(s) online"
    else
        info "PM2: nenhum processo online"
    fi
else
    info "PM2 não instalado"
fi

# Nginx
if command -v nginx &> /dev/null; then
    pass "Nginx: $(nginx -v 2>&1 | cut -d'/' -f2)"
    
    if systemctl is-active --quiet nginx 2>/dev/null; then
        pass "Nginx rodando"
    else
        warn "Nginx instalado mas não está rodando"
    fi
else
    info "Nginx não instalado"
fi

# Git
if command -v git &> /dev/null; then
    pass "Git: $(git --version | cut -d' ' -f3)"
else
    warn "Git não instalado"
fi

# build-essential / Development tools
if command -v gcc &> /dev/null; then
    pass "GCC: $(gcc --version | head -1 | awk '{print $4}')"
else
    warn "build-essential/gcc não instalado"
fi

# libvips (para processamento de imagens)
if command -v vips &> /dev/null || ldconfig -p 2>/dev/null | grep -q libvips; then
    pass "libvips instalado"
else
    info "libvips não instalado (opcional para processamento de imagens)"
fi

# ========================================
# 6. Instalação OmniFlow
# ========================================

section "6. Verificando Instalação OmniFlow"

if [[ -d "$APP_DIR" ]]; then
    pass "Diretório do app existe: $APP_DIR"
    
    # .env
    if [[ -f "$APP_DIR/.env" ]]; then
        pass "Arquivo .env existe"
        
        # Verificar variáveis importantes
        if grep -q "VITE_SUPABASE_URL" "$APP_DIR/.env"; then
            if grep -q "VITE_SUPABASE_URL=$" "$APP_DIR/.env" || grep -q 'VITE_SUPABASE_URL=""' "$APP_DIR/.env"; then
                warn "VITE_SUPABASE_URL está vazio"
            else
                pass "VITE_SUPABASE_URL configurado"
            fi
        else
            warn "VITE_SUPABASE_URL não encontrado"
        fi
    else
        warn "Arquivo .env não encontrado"
    fi
    
    # ecosystem.config.js
    if [[ -f "$APP_DIR/ecosystem.config.js" ]]; then
        pass "ecosystem.config.js existe (PM2)"
    else
        info "ecosystem.config.js não encontrado"
    fi
    
    # node_modules
    if [[ -d "$APP_DIR/node_modules" ]]; then
        pass "node_modules existe"
    else
        warn "node_modules não encontrado - execute npm install"
    fi
    
    # dist (build)
    if [[ -d "$APP_DIR/dist" ]]; then
        pass "Build existe (pasta dist)"
    else
        warn "Build não encontrado - execute npm run build"
    fi
    
    # package.json
    if [[ -f "$APP_DIR/package.json" ]]; then
        pass "package.json existe"
    else
        fail "package.json não encontrado"
    fi
else
    info "OmniFlow não instalado em $APP_DIR"
fi

# ========================================
# 7. Containers Docker
# ========================================

section "7. Verificando Containers Docker"

if command -v docker &> /dev/null && docker info &> /dev/null; then
    RUNNING_CONTAINERS=$(docker ps --format "{{.Names}}" 2>/dev/null | wc -l)
    
    if [[ "$RUNNING_CONTAINERS" -gt 0 ]]; then
        pass "Containers rodando: $RUNNING_CONTAINERS"
        echo ""
        docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null | head -10
    else
        info "Nenhum container rodando"
    fi
    
    # Portainer
    if docker ps --format "{{.Names}}" 2>/dev/null | grep -q "portainer"; then
        pass "Portainer está rodando"
    fi
else
    info "Docker não disponível para verificação"
fi

# ========================================
# 8. Logs e Diretórios
# ========================================

section "8. Verificando Logs e Diretórios"

# Log directory
if [[ -d "/var/log/omniflow" ]]; then
    pass "Diretório de logs: /var/log/omniflow"
else
    info "Diretório de logs não configurado"
fi

# Backup directory
if [[ -d "/opt/omniflow-backups" ]]; then
    BACKUP_COUNT=$(ls -1 /opt/omniflow-backups/*.tar.gz 2>/dev/null | wc -l || echo "0")
    pass "Diretório de backups: /opt/omniflow-backups ($BACKUP_COUNT backups)"
else
    info "Diretório de backups não existe"
fi

# ========================================
# Resumo Final
# ========================================

section "Resumo do Diagnóstico"

echo ""
if [[ $ERRORS -eq 0 ]] && [[ $WARNINGS -eq 0 ]]; then
    echo -e "${GREEN}✓ Sistema pronto para instalação/operação!${NC}"
elif [[ $ERRORS -eq 0 ]]; then
    echo -e "${YELLOW}⚠ $WARNINGS aviso(s) encontrado(s) - instalação pode prosseguir${NC}"
else
    echo -e "${RED}✗ $ERRORS erro(s) e $WARNINGS aviso(s) encontrado(s)${NC}"
    echo ""
    echo -e "${YELLOW}Resolva os erros antes de prosseguir com a instalação.${NC}"
fi

echo ""
echo -e "${BLUE}Comandos úteis:${NC}"
echo "  sudo bash scripts/auto-install.sh    # Instalar OmniFlow"
echo "  docker-compose logs -f               # Ver logs dos containers"
echo "  pm2 logs                             # Ver logs do PM2"
echo "  pm2 status                           # Status dos processos"
echo "  systemctl status nginx               # Status do Nginx"
echo ""

# Doação
echo -e "${MAGENTA}┌───────────────────────────────────────────────────────────────────────────┐${NC}"
echo -e "${MAGENTA}│${NC}   ${WHITE}💝 Gostou do OmniFlow? Apoie o projeto!${NC}"
echo -e "${MAGENTA}│${NC}   ${CYAN}🔑 Pix: ${WHITE}$PIX_KEY${NC} (CPF)"
echo -e "${MAGENTA}└───────────────────────────────────────────────────────────────────────────┘${NC}"
echo ""

exit $ERRORS
