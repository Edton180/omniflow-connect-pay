#!/bin/bash
#===============================================================================
# OmniFlow Connect Pay - Instalador Automático v8.2.0
# Copyright © 2024-2026 - Todos os direitos reservados
#===============================================================================

set -e

# Versão e constantes
VERSION="8.2.0"
APP_DIR="/opt/omniflow"
INSTALL_LOG="/var/log/omniflow-install.log"
DEFAULT_PORT=3000
REPO_URL="https://github.com/aginfranco/omniflow-connect-pay.git"
NODE_VERSION="20"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

# Variáveis globais
OS=""
OS_VERSION=""
CLI_MODE=false
INSTALL_TYPE=""

#===============================================================================
# FUNÇÕES DE UTILIDADE
#===============================================================================

init_log() {
    mkdir -p "$(dirname "$INSTALL_LOG")"
    echo "=== OmniFlow Install Log - $(date) ===" > "$INSTALL_LOG"
}

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$INSTALL_LOG"
}

print_success() { echo -e "    ${GREEN}✓${NC} $1"; log "SUCCESS: $1"; }
print_error() { echo -e "    ${RED}✗${NC} $1"; log "ERROR: $1"; }
print_warning() { echo -e "    ${YELLOW}!${NC} $1"; log "WARNING: $1"; }
print_info() { echo -e "    ${BLUE}ℹ${NC} $1"; log "INFO: $1"; }
print_step() { echo -e "\n    ${CYAN}▶${NC} ${WHITE}$1${NC}"; log "STEP: $1"; }

safe_read() {
    local prompt="$1"
    local default="$2"
    local result=""
    
    if [ -t 0 ]; then
        read -p "    $prompt [$default]: " result
    else
        exec < /dev/tty
        read -p "    $prompt [$default]: " result
        exec <&-
    fi
    
    echo "${result:-$default}"
}

read_menu_choice() {
    local choice=""
    if [ -t 0 ]; then
        read -p "    Escolha uma opção: " choice
    else
        exec < /dev/tty
        read -p "    Escolha uma opção: " choice
        exec <&-
    fi
    echo "$choice"
}

get_server_ip() {
    local ip=""
    ip=$(curl -s --connect-timeout 5 ifconfig.me 2>/dev/null) || \
    ip=$(curl -s --connect-timeout 5 icanhazip.com 2>/dev/null) || \
    ip=$(hostname -I 2>/dev/null | awk '{print $1}') || \
    ip="localhost"
    echo "$ip"
}

#===============================================================================
# AVISOS E DOAÇÃO
#===============================================================================

show_license_warning() {
    echo -e "\n    ${RED}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}                   ${WHITE}AVISO LEGAL IMPORTANTE${NC}                       ${RED}║${NC}"
    echo -e "    ${RED}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${RED}║${NC}                                                                ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Este software é protegido por direitos autorais.             ${RED}║${NC}"
    echo -e "    ${RED}║${NC}                                                                ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${YELLOW}É PROIBIDO:${NC}                                                  ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Uso comercial sem licença válida                            ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Distribuição não autorizada (pirataria)                     ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Modificação para remoção de créditos                        ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Revenda sem autorização expressa                            ${RED}║${NC}"
    echo -e "    ${RED}║${NC}                                                                ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  O uso deste software implica na aceitação dos termos.         ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Violações estão sujeitas às penalidades da Lei 9.609/98.      ${RED}║${NC}"
    echo -e "    ${RED}║${NC}                                                                ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${WHITE}Copyright © 2024-2026 - Todos os direitos reservados${NC}          ${RED}║${NC}"
    echo -e "    ${RED}╚════════════════════════════════════════════════════════════════╝${NC}\n"
    sleep 2
}

show_donation() {
    echo -e "\n    ${GREEN}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}                   ${WHITE}APOIE O PROJETO OMNIFLOW${NC}                     ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  Se este projeto foi útil para você, considere fazer          ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  uma doação para apoiar o desenvolvimento contínuo!           ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}══════════════════════════════════════════════════════${NC}        ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}           PIX (CPF): 04646947285${NC}                             ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}══════════════════════════════════════════════════════${NC}        ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${WHITE}QR Code PIX:${NC}                                                 ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █▀▀▀▀▀█ ▄▄▄▄▄ █▀▀▀▀▀█                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █ ███ █ █▄▄▄█ █ ███ █                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █ ▀▀▀ █ ▀▀▀▀▀ █ ▀▀▀ █                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       ▀▀▀▀▀▀▀ █ █ █ ▀▀▀▀▀▀▀                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${YELLOW}Qualquer valor ajuda a manter o projeto ativo!${NC}               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚════════════════════════════════════════════════════════════════╝${NC}\n"
}

show_banner() {
    clear
    echo -e "${CYAN}"
    echo '    ╔═══════════════════════════════════════════════════════════════╗'
    echo '    ║                                                               ║'
    echo '    ║     ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗  ║'
    echo '    ║    ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗ ║'
    echo '    ║    ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║ ║'
    echo '    ║    ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║ ║'
    echo '    ║    ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝ ║'
    echo '    ║     ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ║'
    echo '    ║                                                               ║'
    echo '    ║              CONNECT PAY - Instalador v8.2.0                  ║'
    echo '    ║                                                               ║'
    echo '    ╚═══════════════════════════════════════════════════════════════╝'
    echo -e "${NC}"
    echo -e "    ${WHITE}Sistema de Atendimento Multicanal com Pagamentos Integrados${NC}"
    echo -e "    ${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n"
}

#===============================================================================
# VERIFICAÇÕES DO SISTEMA
#===============================================================================

check_root() {
    if [ "$EUID" -ne 0 ]; then
        print_error "Este script deve ser executado como root (sudo)"
        exit 1
    fi
}

detect_os() {
    print_step "Detectando sistema operacional"
    
    if [ -f /etc/os-release ]; then
        OS=$(grep -E "^ID=" /etc/os-release | cut -d'=' -f2 | tr -d '"')
        OS_VERSION=$(grep -E "^VERSION_ID=" /etc/os-release | cut -d'=' -f2 | tr -d '"')
    elif [ -f /etc/redhat-release ]; then
        OS="centos"
        OS_VERSION=$(cat /etc/redhat-release | grep -oE '[0-9]+' | head -1)
    elif command -v sw_vers &>/dev/null; then
        OS="macos"
        OS_VERSION=$(sw_vers -productVersion)
    else
        print_error "Sistema operacional não suportado"
        exit 1
    fi
    
    print_success "Detectado: $OS $OS_VERSION"
    log "OS: $OS, Version: $OS_VERSION"
}

check_prerequisites() {
    print_step "Verificando pré-requisitos do sistema"
    local errors=0
    
    # Verificar versão do Kernel (mínimo 4.15)
    local kernel_version=$(uname -r | cut -d'.' -f1-2)
    local kernel_major=$(echo "$kernel_version" | cut -d'.' -f1)
    local kernel_minor=$(echo "$kernel_version" | cut -d'.' -f2)
    
    if [ "$kernel_major" -lt 4 ] || ([ "$kernel_major" -eq 4 ] && [ "$kernel_minor" -lt 15 ]); then
        print_warning "Versão do Kernel antiga ($kernel_version). Recomendado: 4.15+"
        errors=$((errors + 1))
    else
        print_success "Kernel: $kernel_version"
    fi
    
    # Verificar SO suportado
    case $OS in
        ubuntu)
            local major_version=$(echo "$OS_VERSION" | cut -d'.' -f1)
            if [ "$major_version" -lt 20 ]; then
                print_error "Ubuntu $OS_VERSION não suportado. Mínimo: 20.04"
                errors=$((errors + 1))
            else
                print_success "Ubuntu $OS_VERSION suportado"
            fi
            ;;
        debian)
            if [ "${OS_VERSION%%.*}" -lt 10 ]; then
                print_warning "Debian $OS_VERSION pode ter problemas. Recomendado: 10+"
            else
                print_success "Debian $OS_VERSION suportado"
            fi
            ;;
        centos|rhel|almalinux|rocky)
            print_success "$OS $OS_VERSION suportado"
            ;;
        macos)
            print_success "macOS $OS_VERSION (modo desenvolvimento)"
            ;;
        *)
            print_warning "SO não testado oficialmente: $OS"
            ;;
    esac
    
    # Verificar espaço em disco (mínimo 5GB)
    local disk_free=$(df / | tail -1 | awk '{print $4}')
    local disk_free_gb=$((disk_free / 1024 / 1024))
    if [ "$disk_free" -lt 5242880 ]; then
        print_error "Espaço em disco insuficiente (${disk_free_gb}GB livre). Mínimo: 5GB"
        errors=$((errors + 1))
    else
        print_success "Espaço em disco: ${disk_free_gb}GB livre"
    fi
    
    # Verificar RAM (mínimo 2GB)
    local ram_total=$(free -m 2>/dev/null | awk '/^Mem:/{print $2}' || echo "2048")
    if [ "$ram_total" -lt 2048 ]; then
        print_warning "Memória RAM baixa (${ram_total}MB). Recomendado: 2GB+"
    else
        print_success "Memória RAM: ${ram_total}MB"
    fi
    
    # Verificar conectividade
    if ! curl -s --connect-timeout 5 https://google.com > /dev/null 2>&1; then
        print_error "Sem conexão com a internet"
        errors=$((errors + 1))
    else
        print_success "Conexão com internet: OK"
    fi
    
    # Verificar portas disponíveis
    for port in 80 443 $DEFAULT_PORT; do
        if netstat -tuln 2>/dev/null | grep -q ":$port " || ss -tuln 2>/dev/null | grep -q ":$port "; then
            print_warning "Porta $port já está em uso"
        else
            print_success "Porta $port: disponível"
        fi
    done
    
    if [ $errors -gt 0 ]; then
        print_warning "Encontrados $errors problemas. A instalação pode falhar."
        echo ""
        local continue_install=$(safe_read "Deseja continuar mesmo assim? (s/n)" "n")
        if [ "$continue_install" != "s" ] && [ "$continue_install" != "S" ]; then
            print_info "Instalação cancelada pelo usuário"
            exit 1
        fi
    fi
    
    return 0
}

#===============================================================================
# INSTALAÇÃO DE DEPENDÊNCIAS
#===============================================================================

install_base_dependencies() {
    print_step "Instalando dependências base do sistema"
    
    case $OS in
        ubuntu|debian)
            apt-get update -y >> "$INSTALL_LOG" 2>&1
            apt-get install -y \
                curl wget gnupg2 ca-certificates lsb-release \
                apt-transport-https software-properties-common \
                unzip net-tools git \
                build-essential python3 python3-pip \
                libvips-dev libpng-dev libjpeg-dev \
                >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|almalinux|rocky)
            dnf groupinstall -y "Development Tools" >> "$INSTALL_LOG" 2>&1 || \
            yum groupinstall -y "Development Tools" >> "$INSTALL_LOG" 2>&1
            dnf install -y curl wget gnupg2 ca-certificates unzip net-tools git python3 \
                vips-devel libpng-devel libjpeg-devel >> "$INSTALL_LOG" 2>&1 || \
            yum install -y curl wget gnupg2 ca-certificates unzip net-tools git python3 \
                vips-devel libpng-devel libjpeg-devel >> "$INSTALL_LOG" 2>&1
            ;;
        fedora)
            dnf groupinstall -y "Development Tools" >> "$INSTALL_LOG" 2>&1
            dnf install -y curl wget gnupg2 ca-certificates unzip net-tools git python3 \
                vips-devel >> "$INSTALL_LOG" 2>&1
            ;;
        macos)
            if ! command -v brew &>/dev/null; then
                print_info "Instalando Homebrew..."
                /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
            fi
            brew install curl wget git vips >> "$INSTALL_LOG" 2>&1
            ;;
    esac
    
    print_success "Dependências base instaladas (incluindo build-essential e libvips)"
}

ensure_git() {
    if ! command -v git &>/dev/null; then
        print_step "Instalando Git"
        case $OS in
            ubuntu|debian) apt-get install -y git >> "$INSTALL_LOG" 2>&1 ;;
            centos|rhel|almalinux|rocky|fedora) dnf install -y git >> "$INSTALL_LOG" 2>&1 || yum install -y git >> "$INSTALL_LOG" 2>&1 ;;
            macos) brew install git >> "$INSTALL_LOG" 2>&1 ;;
        esac
    fi
    print_success "Git: $(git --version)"
}

ensure_nodejs() {
    print_step "Instalando Node.js v${NODE_VERSION} LTS"
    
    if command -v node &>/dev/null; then
        local current_version=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
        if [ "$current_version" != "$NODE_VERSION" ]; then
            print_info "Atualizando Node.js de v$current_version para v$NODE_VERSION"
        fi
    fi
    
    case $OS in
        ubuntu|debian)
            curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$INSTALL_LOG" 2>&1
            apt-get install -y nodejs >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|almalinux|rocky|fedora)
            curl -fsSL https://rpm.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$INSTALL_LOG" 2>&1
            dnf install -y nodejs >> "$INSTALL_LOG" 2>&1 || yum install -y nodejs >> "$INSTALL_LOG" 2>&1
            ;;
        macos)
            brew install node@${NODE_VERSION} >> "$INSTALL_LOG" 2>&1
            brew link --overwrite node@${NODE_VERSION} >> "$INSTALL_LOG" 2>&1
            ;;
    esac
    
    npm install -g pm2 >> "$INSTALL_LOG" 2>&1
    
    print_success "Node.js: $(node -v)"
    print_success "NPM: $(npm -v)"
    print_success "PM2: $(pm2 -v)"
}

ensure_docker() {
    print_step "Instalando Docker"
    
    if command -v docker &>/dev/null; then
        print_success "Docker já instalado: $(docker --version)"
        return 0
    fi
    
    case $OS in
        ubuntu|debian)
            curl -fsSL https://get.docker.com | bash >> "$INSTALL_LOG" 2>&1
            systemctl enable docker >> "$INSTALL_LOG" 2>&1
            systemctl start docker >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|almalinux|rocky|fedora)
            dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo >> "$INSTALL_LOG" 2>&1 || true
            dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin >> "$INSTALL_LOG" 2>&1 || \
            yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin >> "$INSTALL_LOG" 2>&1
            systemctl enable docker >> "$INSTALL_LOG" 2>&1
            systemctl start docker >> "$INSTALL_LOG" 2>&1
            ;;
        macos)
            print_warning "Por favor, instale o Docker Desktop manualmente: https://docker.com/products/docker-desktop"
            ;;
    esac
    
    print_success "Docker instalado: $(docker --version 2>/dev/null || echo 'verificar instalação')"
}

ensure_docker_compose() {
    print_step "Verificando Docker Compose"
    
    if docker compose version &>/dev/null; then
        print_success "Docker Compose (plugin): $(docker compose version)"
        return 0
    fi
    
    if command -v docker-compose &>/dev/null; then
        print_success "Docker Compose (standalone): $(docker-compose --version)"
        return 0
    fi
    
    mkdir -p /usr/local/lib/docker/cli-plugins
    curl -SL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)" \
        -o /usr/local/lib/docker/cli-plugins/docker-compose >> "$INSTALL_LOG" 2>&1
    chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
    
    print_success "Docker Compose instalado"
}

ensure_nginx() {
    print_step "Instalando Nginx"
    
    case $OS in
        ubuntu|debian)
            apt-get install -y nginx >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|almalinux|rocky|fedora)
            dnf install -y nginx >> "$INSTALL_LOG" 2>&1 || yum install -y nginx >> "$INSTALL_LOG" 2>&1
            ;;
        macos)
            brew install nginx >> "$INSTALL_LOG" 2>&1
            ;;
    esac
    
    systemctl enable nginx >> "$INSTALL_LOG" 2>&1 || true
    systemctl start nginx >> "$INSTALL_LOG" 2>&1 || true
    
    print_success "Nginx instalado"
}

ensure_certbot() {
    print_step "Instalando Certbot (SSL)"
    
    case $OS in
        ubuntu|debian)
            apt-get install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|almalinux|rocky|fedora)
            dnf install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || \
            yum install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1
            ;;
        macos)
            brew install certbot >> "$INSTALL_LOG" 2>&1
            ;;
    esac
    
    print_success "Certbot instalado"
}

#===============================================================================
# CONFIGURAÇÃO DO PROJETO
#===============================================================================

setup_project() {
    print_step "Configurando projeto OmniFlow"
    
    if [ -d "$APP_DIR/.git" ]; then
        print_info "Diretório existente encontrado. Atualizando..."
        cd "$APP_DIR"
        git fetch origin >> "$INSTALL_LOG" 2>&1
        git reset --hard origin/main >> "$INSTALL_LOG" 2>&1 || \
        git reset --hard origin/master >> "$INSTALL_LOG" 2>&1
    else
        print_info "Clonando repositório..."
        rm -rf "$APP_DIR" 2>/dev/null
        git clone "$REPO_URL" "$APP_DIR" >> "$INSTALL_LOG" 2>&1
    fi
    
    cd "$APP_DIR"
    print_success "Projeto configurado em $APP_DIR"
}

setup_env() {
    print_step "Configurando variáveis de ambiente"
    
    cd "$APP_DIR"
    
    if [ -f ".env" ]; then
        print_info "Arquivo .env já existe"
        return 0
    fi
    
    if [ -f ".env.example" ]; then
        cp .env.example .env
        print_success "Arquivo .env criado a partir do exemplo"
    else
        cat > .env << 'EOF'
# OmniFlow Connect Pay - Environment Variables
NODE_ENV=production
PORT=3000

# Supabase (configure com suas credenciais)
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Domínio (opcional)
DOMAIN=
EOF
        print_success "Arquivo .env criado com template padrão"
    fi
    
    print_warning "Configure as variáveis em $APP_DIR/.env antes de usar"
}

install_dependencies() {
    print_step "Instalando dependências do projeto (npm)"
    
    cd "$APP_DIR"
    
    rm -rf node_modules 2>/dev/null
    
    if [ -f "package-lock.json" ]; then
        print_info "Usando npm ci (instalação limpa e reproduzível)"
        if npm ci >> "$INSTALL_LOG" 2>&1; then
            print_success "Dependências instaladas com npm ci"
            return 0
        fi
        print_warning "npm ci falhou, tentando npm install..."
    fi
    
    if npm install >> "$INSTALL_LOG" 2>&1; then
        print_success "Dependências instaladas com npm install"
        return 0
    fi
    
    print_warning "Tentando reconstruir módulos nativos..."
    npm cache clean --force >> "$INSTALL_LOG" 2>&1
    npm rebuild >> "$INSTALL_LOG" 2>&1
    
    if npm install >> "$INSTALL_LOG" 2>&1; then
        print_success "Dependências instaladas após rebuild"
        return 0
    fi
    
    print_error "Falha ao instalar dependências. Verifique $INSTALL_LOG"
    return 1
}

build_project() {
    print_step "Compilando projeto (build)"
    
    cd "$APP_DIR"
    
    if npm run build >> "$INSTALL_LOG" 2>&1; then
        print_success "Projeto compilado com sucesso"
        return 0
    fi
    
    print_error "Falha ao compilar. Verifique $INSTALL_LOG"
    return 1
}

#===============================================================================
# CONFIGURAÇÃO PM2
#===============================================================================

create_pm2_ecosystem() {
    print_step "Criando configuração PM2"
    
    mkdir -p /var/log/omniflow
    chmod 755 /var/log/omniflow
    
    cat > "$APP_DIR/ecosystem.config.js" << 'EOF'
module.exports = {
  apps: [{
    name: 'omniflow',
    script: 'npm',
    args: 'run preview',
    cwd: '/opt/omniflow',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
    error_file: '/var/log/omniflow/error.log',
    out_file: '/var/log/omniflow/out.log',
    merge_logs: true,
    time: true
  }]
};
EOF
    
    print_success "ecosystem.config.js criado"
}

configure_pm2() {
    print_step "Configurando PM2"
    
    cd "$APP_DIR"
    
    create_pm2_ecosystem
    
    pm2 delete omniflow >> "$INSTALL_LOG" 2>&1 || true
    pm2 start ecosystem.config.js >> "$INSTALL_LOG" 2>&1
    pm2 save >> "$INSTALL_LOG" 2>&1
    
    local startup_cmd=$(pm2 startup 2>/dev/null | grep -E "sudo|pm2" | tail -1)
    if [ -n "$startup_cmd" ]; then
        eval "$startup_cmd" >> "$INSTALL_LOG" 2>&1 || true
    fi
    
    print_success "PM2 configurado com auto-restart e startup automático"
}

#===============================================================================
# CONFIGURAÇÃO NGINX
#===============================================================================

configure_nginx() {
    print_step "Configurando Nginx como proxy reverso"
    
    local domain=$(safe_read "Digite o domínio (ou deixe vazio para IP)" "")
    local server_name="${domain:-$(get_server_ip)}"
    
    cat > /etc/nginx/sites-available/omniflow << EOF
upstream omniflow_backend {
    server 127.0.0.1:$DEFAULT_PORT;
    keepalive 64;
}

server {
    listen 80;
    listen [::]:80;
    server_name $server_name;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml;

    location / {
        root $APP_DIR/dist;
        try_files \$uri \$uri/ /index.html;
        
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }

    location /api {
        proxy_pass http://omniflow_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 86400;
    }

    location /health {
        access_log off;
        return 200 'OK';
        add_header Content-Type text/plain;
    }

    location ~ ^/(webhook|api/webhook) {
        proxy_pass http://omniflow_backend;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 300;
    }
}
EOF

    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/ 2>/dev/null || true
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    if nginx -t >> "$INSTALL_LOG" 2>&1; then
        systemctl reload nginx >> "$INSTALL_LOG" 2>&1
        print_success "Nginx configurado para $server_name"
        
        if [ -n "$domain" ]; then
            configure_ssl "$domain"
        fi
    else
        print_error "Erro na configuração do Nginx. Verifique $INSTALL_LOG"
    fi
}

configure_ssl() {
    local domain="$1"
    
    print_step "Configurando SSL com Let's Encrypt"
    
    if certbot --nginx -d "$domain" --non-interactive --agree-tos --email "admin@$domain" >> "$INSTALL_LOG" 2>&1; then
        print_success "SSL configurado para $domain"
        (crontab -l 2>/dev/null; echo "0 12 * * * /usr/bin/certbot renew --quiet") | crontab -
        print_success "Renovação automática de SSL configurada"
    else
        print_warning "Falha ao configurar SSL. Configure manualmente depois."
    fi
}

#===============================================================================
# SCRIPTS DE MANUTENÇÃO
#===============================================================================

create_maintenance_scripts() {
    print_step "Criando scripts de manutenção"
    
    cat > /usr/local/bin/omniflow-backup << 'EOF'
#!/bin/bash
BACKUP_DIR="/var/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"

echo "Criando backup do OmniFlow..."
tar -czf "$BACKUP_DIR/omniflow_$DATE.tar.gz" -C /opt omniflow --exclude='node_modules' --exclude='.git'

ls -t "$BACKUP_DIR"/omniflow_*.tar.gz | tail -n +8 | xargs -r rm

echo "Backup criado: $BACKUP_DIR/omniflow_$DATE.tar.gz"
ls -lh "$BACKUP_DIR/omniflow_$DATE.tar.gz"
EOF

    cat > /usr/local/bin/omniflow-update << 'EOF'
#!/bin/bash
set -e
cd /opt/omniflow

echo "Criando backup antes de atualizar..."
/usr/local/bin/omniflow-backup

echo "Atualizando código..."
git fetch origin
git reset --hard origin/main || git reset --hard origin/master

echo "Instalando dependências..."
npm ci || npm install

echo "Compilando..."
npm run build

echo "Reiniciando serviço..."
pm2 restart omniflow

echo "Atualização concluída!"
pm2 status
EOF

    cat > /usr/local/bin/omniflow-health << 'EOF'
#!/bin/bash
echo "=== OmniFlow Health Check ==="
echo ""

echo "📦 Serviços:"
pm2 list

echo ""
echo "💾 Uso de Disco:"
df -h / | tail -1 | awk '{print "  Usado: "$3" / "$2" ("$5")"}'

echo ""
echo "🧠 Uso de Memória:"
free -h | grep Mem | awk '{print "  Usado: "$3" / "$2}'

echo ""
echo "🌐 Nginx:"
systemctl is-active nginx && echo "  Status: Ativo" || echo "  Status: Inativo"

echo ""
echo "📡 Conectividade:"
curl -s --connect-timeout 5 -o /dev/null -w "  HTTP Status: %{http_code}\n" http://localhost:3000/health || echo "  Erro de conexão"

echo ""
echo "📋 Logs recentes:"
tail -5 /var/log/omniflow/out.log 2>/dev/null || echo "  Sem logs disponíveis"
EOF

    cat > /usr/local/bin/omniflow-diagnose << 'EOF'
#!/bin/bash
echo "=== Diagnóstico Completo OmniFlow ==="
echo ""

echo "📊 Sistema:"
echo "  OS: $(cat /etc/os-release | grep PRETTY_NAME | cut -d'"' -f2)"
echo "  Kernel: $(uname -r)"
echo "  Uptime: $(uptime -p)"

echo ""
echo "📦 Software:"
echo "  Node.js: $(node -v 2>/dev/null || echo 'Não instalado')"
echo "  NPM: $(npm -v 2>/dev/null || echo 'Não instalado')"
echo "  PM2: $(pm2 -v 2>/dev/null || echo 'Não instalado')"
echo "  Docker: $(docker --version 2>/dev/null || echo 'Não instalado')"
echo "  Nginx: $(nginx -v 2>&1 | cut -d'/' -f2 || echo 'Não instalado')"
echo "  Git: $(git --version 2>/dev/null | cut -d' ' -f3 || echo 'Não instalado')"

echo ""
echo "🔌 Portas em uso:"
ss -tuln | grep -E ':80|:443|:3000|:9443' || echo "  Nenhuma porta crítica em uso"

echo ""
echo "🐳 Containers Docker:"
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null || echo "  Docker não disponível"

echo ""
echo "📁 Diretório do App:"
ls -la /opt/omniflow 2>/dev/null | head -10 || echo "  Diretório não encontrado"
EOF

    chmod +x /usr/local/bin/omniflow-*
    
    (crontab -l 2>/dev/null | grep -v omniflow-backup; echo "0 3 * * * /usr/local/bin/omniflow-backup >> /var/log/omniflow/backup.log 2>&1") | crontab -
    
    print_success "Scripts criados: omniflow-backup, omniflow-update, omniflow-health, omniflow-diagnose"
}

#===============================================================================
# INSTALAÇÃO PORTAINER
#===============================================================================

install_portainer() {
    print_step "Instalando Portainer"
    
    docker volume create portainer_data >> "$INSTALL_LOG" 2>&1
    
    docker stop portainer >> "$INSTALL_LOG" 2>&1 || true
    docker rm portainer >> "$INSTALL_LOG" 2>&1 || true
    
    docker run -d \
        --name portainer \
        --restart=always \
        -p 9443:9443 \
        -v /var/run/docker.sock:/var/run/docker.sock \
        -v portainer_data:/data \
        portainer/portainer-ce:latest >> "$INSTALL_LOG" 2>&1
    
    print_success "Portainer instalado na porta 9443"
}

#===============================================================================
# RESUMO E FINALIZAÇÃO
#===============================================================================

show_summary() {
    local ip=$(get_server_ip)
    
    echo -e "\n    ${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}              ${WHITE}INSTALAÇÃO CONCLUÍDA COM SUCESSO!${NC}                ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠═══════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}                                                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}OmniFlow Connect Pay v$VERSION${NC}                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${WHITE}Acesse:${NC}                                                      ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • App:       ${CYAN}http://$ip${NC}                             ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • Portainer: ${CYAN}https://$ip:9443${NC}                       ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${WHITE}Comandos úteis:${NC}                                              ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}omniflow-health${NC}    - Verificar status                      ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}omniflow-backup${NC}    - Criar backup                          ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}omniflow-update${NC}    - Atualizar sistema                     ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}omniflow-diagnose${NC}  - Diagnóstico completo                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}pm2 logs omniflow${NC}  - Ver logs em tempo real                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${WHITE}Diretório:${NC} $APP_DIR                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${WHITE}Logs:${NC} /var/log/omniflow/                                      ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}\n"
    
    show_donation
}

#===============================================================================
# MODOS DE INSTALAÇÃO
#===============================================================================

install_vps() {
    print_step "Iniciando instalação VPS completa"
    
    check_prerequisites
    install_base_dependencies
    ensure_git
    ensure_nodejs
    ensure_docker
    ensure_docker_compose
    ensure_nginx
    ensure_certbot
    setup_project
    setup_env
    install_dependencies
    build_project
    configure_pm2
    configure_nginx
    install_portainer
    create_maintenance_scripts
    
    show_summary
}

install_docker_mode() {
    print_step "Iniciando instalação Docker Compose"
    
    check_prerequisites
    ensure_git
    ensure_docker
    ensure_docker_compose
    setup_project
    setup_env
    
    cd "$APP_DIR"
    
    docker compose down >> "$INSTALL_LOG" 2>&1 || true
    docker compose up -d --build >> "$INSTALL_LOG" 2>&1
    
    install_portainer
    create_maintenance_scripts
    
    show_summary
}

install_localhost() {
    print_step "Iniciando instalação para desenvolvimento local"
    
    APP_DIR="${APP_DIR:-$(pwd)/omniflow}"
    
    ensure_git
    ensure_nodejs
    
    if [ ! -d "$APP_DIR" ]; then
        git clone "$REPO_URL" "$APP_DIR" >> "$INSTALL_LOG" 2>&1
    fi
    
    cd "$APP_DIR"
    setup_env
    
    npm install >> "$INSTALL_LOG" 2>&1
    
    echo -e "\n    ${GREEN}Instalação de desenvolvimento concluída!${NC}"
    echo -e "    ${CYAN}Execute: cd $APP_DIR && npm run dev${NC}\n"
    
    show_donation
}

install_cpanel() {
    echo -e "\n    ${YELLOW}Instalação cPanel/Shared Hosting${NC}"
    echo -e "    ${WHITE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo ""
    echo -e "    Para ambientes cPanel/hosting compartilhado:"
    echo ""
    echo -e "    ${CYAN}1.${NC} Clone o repositório localmente:"
    echo -e "       ${YELLOW}git clone $REPO_URL${NC}"
    echo ""
    echo -e "    ${CYAN}2.${NC} Instale dependências e compile:"
    echo -e "       ${YELLOW}npm install && npm run build${NC}"
    echo ""
    echo -e "    ${CYAN}3.${NC} Faça upload da pasta ${WHITE}dist/${NC} para public_html"
    echo ""
    echo -e "    ${CYAN}4.${NC} Configure .htaccess para SPA routing:"
    echo -e "       ${YELLOW}RewriteEngine On${NC}"
    echo -e "       ${YELLOW}RewriteBase /${NC}"
    echo -e "       ${YELLOW}RewriteRule ^index\\.html\$ - [L]${NC}"
    echo -e "       ${YELLOW}RewriteCond %{REQUEST_FILENAME} !-f${NC}"
    echo -e "       ${YELLOW}RewriteCond %{REQUEST_FILENAME} !-d${NC}"
    echo -e "       ${YELLOW}RewriteRule . /index.html [L]${NC}"
    echo ""
    
    show_donation
}

#===============================================================================
# MENU PRINCIPAL
#===============================================================================

show_menu() {
    echo ""
    echo -e "    ${WHITE}Selecione o modo de instalação:${NC}"
    echo ""
    echo -e "    ${CYAN}1)${NC} VPS/Servidor Dedicado ${GREEN}(Recomendado)${NC}"
    echo -e "       Node.js + PM2 + Nginx + SSL + Portainer"
    echo ""
    echo -e "    ${CYAN}2)${NC} Docker Compose"
    echo -e "       Containers isolados com orquestração"
    echo ""
    echo -e "    ${CYAN}3)${NC} Localhost/Desenvolvimento"
    echo -e "       Ambiente de desenvolvimento local"
    echo ""
    echo -e "    ${CYAN}4)${NC} cPanel/Hosting Compartilhado"
    echo -e "       Instruções para upload manual"
    echo ""
    echo -e "    ${CYAN}5)${NC} Apenas Portainer"
    echo -e "       Gerenciador de containers Docker"
    echo ""
    echo -e "    ${CYAN}6)${NC} Diagnóstico do Sistema"
    echo -e "       Verificar ambiente e dependências"
    echo ""
    echo -e "    ${CYAN}0)${NC} Sair"
    echo ""
}

run_diagnostics() {
    print_step "Executando diagnóstico do sistema"
    
    echo ""
    echo -e "    ${WHITE}═══ DIAGNÓSTICO DO SISTEMA ═══${NC}"
    echo ""
    
    echo -e "    ${CYAN}Sistema Operacional:${NC}"
    echo -e "    • OS: ${WHITE}$(cat /etc/os-release 2>/dev/null | grep PRETTY_NAME | cut -d'"' -f2 || echo 'N/A')${NC}"
    echo -e "    • Kernel: ${WHITE}$(uname -r)${NC}"
    echo -e "    • Arquitetura: ${WHITE}$(uname -m)${NC}"
    echo ""
    
    echo -e "    ${CYAN}Software Instalado:${NC}"
    command -v git &>/dev/null && echo -e "    • Git: ${GREEN}$(git --version | cut -d' ' -f3)${NC}" || echo -e "    • Git: ${RED}Não instalado${NC}"
    command -v node &>/dev/null && echo -e "    • Node.js: ${GREEN}$(node -v)${NC}" || echo -e "    • Node.js: ${RED}Não instalado${NC}"
    command -v npm &>/dev/null && echo -e "    • NPM: ${GREEN}$(npm -v)${NC}" || echo -e "    • NPM: ${RED}Não instalado${NC}"
    command -v pm2 &>/dev/null && echo -e "    • PM2: ${GREEN}$(pm2 -v)${NC}" || echo -e "    • PM2: ${RED}Não instalado${NC}"
    command -v docker &>/dev/null && echo -e "    • Docker: ${GREEN}$(docker --version 2>/dev/null | cut -d' ' -f3 | tr -d ',')${NC}" || echo -e "    • Docker: ${RED}Não instalado${NC}"
    command -v nginx &>/dev/null && echo -e "    • Nginx: ${GREEN}$(nginx -v 2>&1 | cut -d'/' -f2)${NC}" || echo -e "    • Nginx: ${RED}Não instalado${NC}"
    command -v certbot &>/dev/null && echo -e "    • Certbot: ${GREEN}Instalado${NC}" || echo -e "    • Certbot: ${RED}Não instalado${NC}"
    echo ""
    
    echo -e "    ${CYAN}Recursos do Sistema:${NC}"
    echo -e "    • RAM: ${WHITE}$(free -h | awk '/^Mem:/{print $2}')${NC} total"
    echo -e "    • Disco: ${WHITE}$(df -h / | tail -1 | awk '{print $4}')${NC} livre"
    echo ""
    
    echo -e "    ${CYAN}Portas em Uso:${NC}"
    for port in 80 443 3000 9443; do
        if ss -tuln 2>/dev/null | grep -q ":$port " || netstat -tuln 2>/dev/null | grep -q ":$port "; then
            echo -e "    • Porta $port: ${YELLOW}Em uso${NC}"
        else
            echo -e "    • Porta $port: ${GREEN}Disponível${NC}"
        fi
    done
    echo ""
    
    echo -e "    ${CYAN}Serviços:${NC}"
    systemctl is-active nginx &>/dev/null && echo -e "    • Nginx: ${GREEN}Ativo${NC}" || echo -e "    • Nginx: ${RED}Inativo${NC}"
    systemctl is-active docker &>/dev/null && echo -e "    • Docker: ${GREEN}Ativo${NC}" || echo -e "    • Docker: ${RED}Inativo${NC}"
    pm2 list 2>/dev/null | grep -q "omniflow" && echo -e "    • OmniFlow (PM2): ${GREEN}Ativo${NC}" || echo -e "    • OmniFlow (PM2): ${RED}Inativo${NC}"
    echo ""
}

main_menu() {
    while true; do
        show_menu
        local choice=$(read_menu_choice)
        
        case $choice in
            1) install_vps; break ;;
            2) install_docker_mode; break ;;
            3) install_localhost; break ;;
            4) install_cpanel; break ;;
            5) ensure_docker; install_portainer; show_donation; break ;;
            6) run_diagnostics ;;
            0) echo -e "\n    ${CYAN}Até logo!${NC}\n"; exit 0 ;;
            *) print_error "Opção inválida" ;;
        esac
    done
}

#===============================================================================
# CLI PARSER
#===============================================================================

show_help() {
    echo ""
    echo "OmniFlow Connect Pay - Instalador v$VERSION"
    echo ""
    echo "Uso: $0 [opções]"
    echo ""
    echo "Opções:"
    echo "  --vps           Instalação completa para VPS"
    echo "  --docker        Instalação via Docker Compose"
    echo "  --localhost     Instalação para desenvolvimento"
    echo "  --cpanel        Instruções para cPanel"
    echo "  --portainer     Instalar apenas Portainer"
    echo "  --diagnose      Executar diagnóstico"
    echo "  --help, -h      Mostrar esta ajuda"
    echo ""
}

parse_args() {
    while [ $# -gt 0 ]; do
        case "$1" in
            --vps) CLI_MODE=true; INSTALL_TYPE="vps" ;;
            --docker) CLI_MODE=true; INSTALL_TYPE="docker" ;;
            --localhost) CLI_MODE=true; INSTALL_TYPE="localhost" ;;
            --cpanel) CLI_MODE=true; INSTALL_TYPE="cpanel" ;;
            --portainer) CLI_MODE=true; INSTALL_TYPE="portainer" ;;
            --diagnose) CLI_MODE=true; INSTALL_TYPE="diagnose" ;;
            --help|-h) show_help; exit 0 ;;
            *) print_error "Opção desconhecida: $1"; show_help; exit 1 ;;
        esac
        shift
    done
}

#===============================================================================
# MAIN
#===============================================================================

main() {
    init_log
    parse_args "$@"
    
    show_license_warning
    show_donation
    
    if [ "$CLI_MODE" = true ]; then
        show_banner
        [ "$OS" != "macos" ] && check_root
        detect_os
        
        case $INSTALL_TYPE in
            vps) install_vps ;;
            docker) install_docker_mode ;;
            localhost) install_localhost ;;
            cpanel) install_cpanel ;;
            portainer) ensure_docker; install_portainer; show_donation ;;
            diagnose) run_diagnostics ;;
        esac
    else
        show_banner
        [ "$OS" != "macos" ] && check_root
        detect_os
        main_menu
    fi
}

main "$@"
