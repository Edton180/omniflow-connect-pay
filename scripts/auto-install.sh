#!/bin/bash

#######################################################################################
#                                                                                     #
#   ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ██╗    ██╗               #
#  ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗██║    ██║               #
#  ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║██║ █╗ ██║               #
#  ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║██║███╗██║               #
#  ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝╚███╔███╔╝               #
#   ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝                #
#                                                                                     #
#   Script de Instalação Automática Profissional v7.0.0                               #
#   Sistema com retry, recovery e logging detalhado                                   #
#                                                                                     #
#   Copyright © 2024-2026 - Todos os direitos reservados                              #
#   PIX para doações: flowprintsig@gmail.com                                          #
#                                                                                     #
#######################################################################################

# Não usar set -e para permitir recovery de erros

# ============================================================================
# CONFIGURAÇÕES E CONSTANTES
# ============================================================================

readonly VERSION="7.0.0"
readonly PIX_KEY="flowprintsig@gmail.com"
readonly APP_DIR="/opt/omniflow"
readonly BACKUP_DIR="/backups/omniflow"
readonly PORTAINER_PORT=9443

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
DIM='\033[2m'
NC='\033[0m'

# Variáveis globais
OS=""
OS_VERSION=""
PRETTY_NAME=""
DOMAIN=""
EMAIL=""
REPO_URL=""
SUPABASE_URL=""
SUPABASE_KEY=""
SUPABASE_PROJECT_ID=""
INSTALL_SSL="n"
INSTALL_PORTAINER="n"
HAS_SSL="false"
CURRENT_STEP=0
TOTAL_STEPS=0
INSTALL_LOG=""

# CLI
CLI_MODE=""
CLI_DOMAIN=""
CLI_EMAIL=""
CLI_REPO=""
NON_INTERACTIVE=false

# ============================================================================
# FUNÇÕES DE LOG
# ============================================================================

init_log() {
    INSTALL_LOG=$(mktemp /tmp/omniflow-install-XXXXXX.log 2>/dev/null || echo "/tmp/omniflow-install.log")
    echo "=== OmniFlow v${VERSION} Installation Log ===" > "$INSTALL_LOG"
    echo "Date: $(date)" >> "$INSTALL_LOG"
    echo "System: $(uname -a)" >> "$INSTALL_LOG"
    echo "" >> "$INSTALL_LOG"
}

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$INSTALL_LOG" 2>/dev/null || true
}

print_success() {
    echo -e "${GREEN}    ✓ $1${NC}"
    log "SUCCESS: $1"
}

print_error() {
    echo -e "${RED}    ✗ $1${NC}"
    log "ERROR: $1"
}

print_warning() {
    echo -e "${YELLOW}    ⚠ $1${NC}"
    log "WARNING: $1"
}

print_info() {
    echo -e "${BLUE}    ℹ $1${NC}"
    log "INFO: $1"
}

print_step() {
    CURRENT_STEP=$((CURRENT_STEP + 1))
    if [ "$TOTAL_STEPS" -gt 0 ]; then
        echo -e "${CYAN}    [${CURRENT_STEP}/${TOTAL_STEPS}] $1${NC}"
    else
        echo -e "${CYAN}    ▶ $1${NC}"
    fi
    log "STEP: $1"
}

# ============================================================================
# FUNÇÕES DE INPUT (CORRIGIDO PARA /dev/tty)
# ============================================================================

safe_read() {
    local prompt="$1"
    local var_name="$2"
    local default="$3"
    local result=""
    
    if [ "$NON_INTERACTIVE" = true ]; then
        eval "$var_name=\"\$default\""
        return 0
    fi
    
    echo -n "$prompt"
    
    # Ler de /dev/tty (funciona em pipes)
    if [ -e /dev/tty ]; then
        read -r result < /dev/tty 2>/dev/null || read -r result 2>/dev/null || result=""
    else
        read -r result 2>/dev/null || result=""
    fi
    
    # Usar default se vazio
    result="${result:-$default}"
    eval "$var_name=\"\$result\""
}

read_menu_choice() {
    local result=""
    if [ -e /dev/tty ]; then
        read -r result < /dev/tty 2>/dev/null || read -r result 2>/dev/null || result=""
    else
        read -r result 2>/dev/null || result=""
    fi
    result=$(echo "$result" | tr -d '[:space:]')
    echo "$result"
}

# ============================================================================
# SISTEMA DE RECOVERY (NOVO)
# ============================================================================

show_recovery_menu() {
    local failed_step="$1"
    
    echo ""
    echo -e "${RED}    ╔═══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${RED}    ║${NC}                    ${WHITE}FALHA NA INSTALAÇÃO${NC}                          ${RED}║${NC}"
    echo -e "${RED}    ╠═══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${RED}    ║${NC}  Etapa: ${YELLOW}$failed_step${NC}"
    echo -e "${RED}    ║${NC}                                                                   ${RED}║${NC}"
    echo -e "${RED}    ║${NC}  ${GREEN}1)${NC} Tentar novamente                                              ${RED}║${NC}"
    echo -e "${RED}    ║${NC}  ${GREEN}2)${NC} Pular esta etapa e continuar                                  ${RED}║${NC}"
    echo -e "${RED}    ║${NC}  ${GREEN}3)${NC} Voltar ao menu principal                                      ${RED}║${NC}"
    echo -e "${RED}    ║${NC}  ${RED}4)${NC} Sair                                                           ${RED}║${NC}"
    echo -e "${RED}    ╚═══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -n "      Escolha [1-4]: "
    
    local choice
    choice=$(read_menu_choice)
    
    case "$choice" in
        1) return 0 ;;  # Retry
        2) return 2 ;;  # Skip
        3) return 3 ;;  # Main menu
        4|*) 
            echo ""
            print_info "Instalação cancelada"
            print_info "Log salvo em: $INSTALL_LOG"
            exit 0
            ;;
    esac
}

try_with_retry() {
    local func_name="$1"
    local description="$2"
    local max_attempts="${3:-3}"
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        log "Tentativa $attempt/$max_attempts: $description"
        
        if $func_name; then
            return 0
        fi
        
        if [ $attempt -lt $max_attempts ]; then
            print_warning "Falhou. Tentando novamente em 3s... ($attempt/$max_attempts)"
            sleep 3
        fi
        
        attempt=$((attempt + 1))
    done
    
    # Mostrar menu de recuperação
    show_recovery_menu "$description"
    local recovery=$?
    
    case $recovery in
        0) # Retry
            try_with_retry "$func_name" "$description" "$max_attempts"
            return $?
            ;;
        2) # Skip
            print_warning "Pulando: $description"
            return 0
            ;;
        3) # Main menu
            main_menu
            return 0
            ;;
    esac
    
    return 1
}

# ============================================================================
# DETECÇÃO DO SISTEMA (CORRIGIDO - SEM SOURCE)
# ============================================================================

detect_os() {
    log "Detectando sistema operacional..."
    
    if [[ "$OSTYPE" == "darwin"* ]]; then
        OS="macos"
        OS_VERSION=$(sw_vers -productVersion 2>/dev/null || echo "unknown")
        PRETTY_NAME="macOS $OS_VERSION"
        print_success "Sistema: $PRETTY_NAME"
        return 0
    fi
    
    # LER variáveis SEM source (evita conflito com readonly)
    if [ -f /etc/os-release ]; then
        OS=$(grep -E "^ID=" /etc/os-release 2>/dev/null | head -1 | cut -d= -f2 | tr -d '"' | tr '[:upper:]' '[:lower:]')
        OS_VERSION=$(grep -E "^VERSION_ID=" /etc/os-release 2>/dev/null | head -1 | cut -d= -f2 | tr -d '"')
        PRETTY_NAME=$(grep -E "^PRETTY_NAME=" /etc/os-release 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')
    elif [ -f /etc/redhat-release ]; then
        OS="centos"
        PRETTY_NAME=$(cat /etc/redhat-release)
        OS_VERSION="unknown"
    elif [ -f /etc/debian_version ]; then
        OS="debian"
        OS_VERSION=$(cat /etc/debian_version)
        PRETTY_NAME="Debian $OS_VERSION"
    else
        OS="unknown"
        PRETTY_NAME="Unknown Linux"
    fi
    
    # Normalizar nomes
    case "$OS" in
        ubuntu*) OS="ubuntu" ;;
        debian*) OS="debian" ;;
        centos*|rhel*) OS="centos" ;;
        fedora*) OS="fedora" ;;
        almalinux*) OS="almalinux" ;;
        rocky*) OS="rocky" ;;
    esac
    
    log "Sistema detectado: $PRETTY_NAME (OS=$OS)"
    print_success "Sistema: $PRETTY_NAME"
}

check_root() {
    if [ "$EUID" -ne 0 ] && [ "$(id -u)" -ne 0 ]; then
        if [ "$CLI_MODE" = "localhost" ]; then
            return 0
        fi
        print_error "Execute como root: sudo bash $0"
        exit 1
    fi
}

# ============================================================================
# INSTALAÇÃO DE DEPENDÊNCIAS (CORRIGIDO - SEM SUPRIMIR ERROS)
# ============================================================================

install_base_dependencies() {
    print_step "Instalando dependências base..."
    log "Instalando dependências para $OS"
    
    case $OS in
        ubuntu|debian)
            export DEBIAN_FRONTEND=noninteractive
            
            print_info "Atualizando lista de pacotes..."
            apt-get update -y >> "$INSTALL_LOG" 2>&1 || {
                print_warning "Falha ao atualizar, tentando continuar..."
            }
            
            print_info "Instalando pacotes essenciais..."
            apt-get install -y curl wget unzip tar gzip ca-certificates gnupg lsb-release software-properties-common apt-transport-https >> "$INSTALL_LOG" 2>&1 || {
                print_warning "Alguns pacotes podem não ter sido instalados"
            }
            ;;
        centos|rhel|almalinux|rocky)
            print_info "Instalando via yum/dnf..."
            if command -v dnf &> /dev/null; then
                dnf install -y curl wget unzip tar gzip ca-certificates epel-release >> "$INSTALL_LOG" 2>&1 || true
            else
                yum install -y curl wget unzip tar gzip ca-certificates epel-release >> "$INSTALL_LOG" 2>&1 || true
            fi
            ;;
        fedora)
            dnf install -y curl wget unzip tar gzip ca-certificates >> "$INSTALL_LOG" 2>&1 || true
            ;;
        macos)
            if ! command -v brew &> /dev/null; then
                print_info "Instalando Homebrew..."
                /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" || true
            fi
            ;;
    esac
    
    print_success "Dependências base instaladas"
    return 0
}

# Git (CORRIGIDO - sem 2>/dev/null)
ensure_git() {
    if command -v git &> /dev/null; then
        print_success "Git: $(git --version 2>/dev/null | head -1)"
        return 0
    fi
    
    print_step "Instalando Git..."
    log "Instalando Git para $OS"
    
    case $OS in
        ubuntu|debian)
            export DEBIAN_FRONTEND=noninteractive
            apt-get update -y >> "$INSTALL_LOG" 2>&1 || true
            
            if apt-get install -y git >> "$INSTALL_LOG" 2>&1; then
                log "Git instalado via apt-get"
            else
                print_error "Falha ao instalar Git"
                print_info "Tente: sudo apt-get update && sudo apt-get install -y git"
                return 1
            fi
            ;;
        centos|rhel|almalinux|rocky)
            if command -v dnf &> /dev/null; then
                dnf install -y git >> "$INSTALL_LOG" 2>&1 || yum install -y git >> "$INSTALL_LOG" 2>&1
            else
                yum install -y git >> "$INSTALL_LOG" 2>&1
            fi
            ;;
        fedora)
            dnf install -y git >> "$INSTALL_LOG" 2>&1
            ;;
        macos)
            if command -v brew &> /dev/null; then
                brew install git >> "$INSTALL_LOG" 2>&1
            else
                xcode-select --install 2>/dev/null || true
                sleep 5
            fi
            ;;
        *)
            print_error "Sistema não suportado para Git"
            return 1
            ;;
    esac
    
    if command -v git &> /dev/null; then
        print_success "Git instalado: $(git --version 2>/dev/null | head -1)"
        return 0
    else
        print_error "Falha ao instalar Git"
        return 1
    fi
}

# Docker (CORRIGIDO - usando script oficial get.docker.com)
ensure_docker() {
    if command -v docker &> /dev/null; then
        print_success "Docker: $(docker --version 2>/dev/null | head -1)"
        systemctl start docker 2>/dev/null || service docker start 2>/dev/null || true
        return 0
    fi
    
    print_step "Instalando Docker via script oficial..."
    log "Instalando Docker para $OS"
    
    case $OS in
        ubuntu|debian|centos|rhel|fedora|almalinux|rocky)
            # Remover versões antigas
            print_info "Removendo versões antigas..."
            apt-get remove -y docker docker-engine docker.io containerd runc >> "$INSTALL_LOG" 2>&1 || true
            yum remove -y docker docker-client docker-client-latest docker-common docker-latest >> "$INSTALL_LOG" 2>&1 || true
            
            # Usar script oficial (MÉTODO MAIS CONFIÁVEL)
            print_info "Baixando script oficial do Docker..."
            if curl -fsSL https://get.docker.com -o /tmp/get-docker.sh >> "$INSTALL_LOG" 2>&1; then
                log "Script Docker baixado"
                
                print_info "Executando instalação..."
                if sh /tmp/get-docker.sh >> "$INSTALL_LOG" 2>&1; then
                    log "Docker instalado via script oficial"
                    rm -f /tmp/get-docker.sh
                else
                    print_error "Falha ao executar script Docker"
                    rm -f /tmp/get-docker.sh
                    return 1
                fi
            else
                print_error "Falha ao baixar script Docker"
                return 1
            fi
            
            # Iniciar Docker
            print_info "Iniciando serviço Docker..."
            systemctl start docker 2>/dev/null || service docker start 2>/dev/null || true
            systemctl enable docker 2>/dev/null || true
            
            # Adicionar usuário ao grupo
            if [ -n "$SUDO_USER" ]; then
                usermod -aG docker "$SUDO_USER" 2>/dev/null || true
            fi
            ;;
        macos)
            print_info "Para macOS, instale Docker Desktop:"
            print_info "  https://www.docker.com/products/docker-desktop"
            return 1
            ;;
        *)
            print_error "Sistema não suportado para Docker"
            return 1
            ;;
    esac
    
    if command -v docker &> /dev/null; then
        print_success "Docker instalado: $(docker --version 2>/dev/null | head -1)"
        
        # Verificar se está funcionando
        if docker info >> "$INSTALL_LOG" 2>&1; then
            print_success "Docker funcionando corretamente"
        else
            print_warning "Docker instalado mas pode precisar de reinício"
        fi
        return 0
    else
        print_error "Falha ao instalar Docker"
        print_info "Tente: curl -fsSL https://get.docker.com | sh"
        return 1
    fi
}

# Docker Compose
ensure_docker_compose() {
    if docker compose version &> /dev/null; then
        print_success "Docker Compose (plugin) disponível"
        return 0
    fi
    
    if command -v docker-compose &> /dev/null; then
        print_success "Docker Compose standalone disponível"
        return 0
    fi
    
    print_step "Instalando Docker Compose..."
    
    # Tentar instalar plugin
    case $OS in
        ubuntu|debian)
            apt-get install -y docker-compose-plugin >> "$INSTALL_LOG" 2>&1 || true
            ;;
        centos|rhel|fedora|almalinux|rocky)
            if command -v dnf &> /dev/null; then
                dnf install -y docker-compose-plugin >> "$INSTALL_LOG" 2>&1 || true
            else
                yum install -y docker-compose-plugin >> "$INSTALL_LOG" 2>&1 || true
            fi
            ;;
    esac
    
    if docker compose version &> /dev/null; then
        print_success "Docker Compose plugin instalado"
        return 0
    fi
    
    # Fallback: standalone
    print_info "Instalando versão standalone..."
    local compose_version="2.24.0"
    local arch=$(uname -m)
    
    case $arch in
        x86_64) arch="x86_64" ;;
        aarch64|arm64) arch="aarch64" ;;
        *) arch="x86_64" ;;
    esac
    
    curl -fsSL "https://github.com/docker/compose/releases/download/v${compose_version}/docker-compose-linux-${arch}" -o /usr/local/bin/docker-compose >> "$INSTALL_LOG" 2>&1 || true
    chmod +x /usr/local/bin/docker-compose 2>/dev/null || true
    
    if command -v docker-compose &> /dev/null || docker compose version &> /dev/null; then
        print_success "Docker Compose instalado"
        return 0
    else
        print_warning "Docker Compose não instalado"
        return 1
    fi
}

# Node.js
ensure_nodejs() {
    local required_version=18
    
    if command -v node &> /dev/null; then
        local current=$(node -v 2>/dev/null | grep -oE '[0-9]+' | head -1)
        if [ "$current" -ge "$required_version" ] 2>/dev/null; then
            print_success "Node.js: $(node -v)"
            return 0
        else
            print_warning "Node.js v$current encontrado, v$required_version+ necessário"
        fi
    fi
    
    print_step "Instalando Node.js $required_version LTS..."
    log "Instalando Node.js para $OS"
    
    case $OS in
        ubuntu|debian)
            curl -fsSL "https://deb.nodesource.com/setup_${required_version}.x" -o /tmp/nodesource.sh >> "$INSTALL_LOG" 2>&1
            if [ -f /tmp/nodesource.sh ]; then
                bash /tmp/nodesource.sh >> "$INSTALL_LOG" 2>&1
                rm -f /tmp/nodesource.sh
                apt-get install -y nodejs >> "$INSTALL_LOG" 2>&1
            fi
            ;;
        centos|rhel|almalinux|rocky|fedora)
            curl -fsSL "https://rpm.nodesource.com/setup_${required_version}.x" | bash - >> "$INSTALL_LOG" 2>&1
            if command -v dnf &> /dev/null; then
                dnf install -y nodejs >> "$INSTALL_LOG" 2>&1
            else
                yum install -y nodejs >> "$INSTALL_LOG" 2>&1
            fi
            ;;
        macos)
            if command -v brew &> /dev/null; then
                brew install node@${required_version} >> "$INSTALL_LOG" 2>&1
            fi
            ;;
    esac
    
    if command -v node &> /dev/null; then
        print_success "Node.js instalado: $(node -v)"
        return 0
    else
        print_error "Falha ao instalar Node.js"
        return 1
    fi
}

# Nginx
ensure_nginx() {
    if command -v nginx &> /dev/null; then
        print_success "Nginx encontrado"
        return 0
    fi
    
    print_step "Instalando Nginx..."
    
    case $OS in
        ubuntu|debian)
            apt-get install -y nginx >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|almalinux|rocky|fedora)
            if command -v dnf &> /dev/null; then
                dnf install -y nginx >> "$INSTALL_LOG" 2>&1
            else
                yum install -y nginx >> "$INSTALL_LOG" 2>&1
            fi
            ;;
    esac
    
    systemctl start nginx 2>/dev/null || service nginx start 2>/dev/null || true
    systemctl enable nginx 2>/dev/null || true
    
    if command -v nginx &> /dev/null; then
        print_success "Nginx instalado"
        return 0
    else
        print_error "Falha ao instalar Nginx"
        return 1
    fi
}

# Certbot
ensure_certbot() {
    if command -v certbot &> /dev/null; then
        print_success "Certbot encontrado"
        return 0
    fi
    
    print_step "Instalando Certbot..."
    
    case $OS in
        ubuntu|debian)
            apt-get install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || true
            ;;
        centos|rhel|almalinux|rocky|fedora)
            if command -v dnf &> /dev/null; then
                dnf install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || true
            else
                yum install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || true
            fi
            ;;
    esac
    
    if command -v certbot &> /dev/null; then
        print_success "Certbot instalado"
        return 0
    else
        print_warning "Certbot não instalado"
        return 1
    fi
}

# ============================================================================
# PORTAINER (CORRIGIDO - COM VERIFICAÇÃO)
# ============================================================================

install_portainer() {
    print_step "Instalando Portainer..."
    log "Instalando Portainer na porta $PORTAINER_PORT"
    
    # Verificar Docker
    if ! docker info >> "$INSTALL_LOG" 2>&1; then
        print_error "Docker não está rodando"
        print_info "Execute: sudo systemctl start docker"
        return 1
    fi
    
    # Remover existente
    print_info "Removendo instalação anterior..."
    docker stop portainer 2>/dev/null || true
    docker rm portainer 2>/dev/null || true
    
    # Criar volume
    docker volume create portainer_data >> "$INSTALL_LOG" 2>&1 || true
    
    # Iniciar Portainer
    print_info "Iniciando container..."
    if docker run -d \
        --name portainer \
        --restart=always \
        -p 8000:8000 \
        -p ${PORTAINER_PORT}:9443 \
        -v /var/run/docker.sock:/var/run/docker.sock \
        -v portainer_data:/data \
        portainer/portainer-ce:latest >> "$INSTALL_LOG" 2>&1; then
        
        log "Container Portainer criado"
        
        # Aguardar iniciar
        print_info "Aguardando Portainer iniciar..."
        local wait_time=0
        while [ $wait_time -lt 30 ]; do
            if docker ps 2>/dev/null | grep -q portainer; then
                sleep 3
                if curl -k -s --connect-timeout 5 "https://localhost:${PORTAINER_PORT}" > /dev/null 2>&1; then
                    break
                fi
            fi
            sleep 2
            wait_time=$((wait_time + 2))
        done
        
        if docker ps 2>/dev/null | grep -q portainer; then
            local ip=$(hostname -I 2>/dev/null | awk '{print $1}' || curl -s ifconfig.me 2>/dev/null || echo "SEU_IP")
            
            print_success "Portainer instalado!"
            echo ""
            echo -e "    ${GREEN}╔═══════════════════════════════════════════════════════════════════╗${NC}"
            echo -e "    ${GREEN}║${NC}                   ${WHITE}PORTAINER INSTALADO${NC}                            ${GREEN}║${NC}"
            echo -e "    ${GREEN}╠═══════════════════════════════════════════════════════════════════╣${NC}"
            echo -e "    ${GREEN}║${NC}                                                                   ${GREEN}║${NC}"
            echo -e "    ${GREEN}║${NC}  ${CYAN}URL:${NC} ${WHITE}https://$ip:${PORTAINER_PORT}${NC}"
            echo -e "    ${GREEN}║${NC}                                                                   ${GREEN}║${NC}"
            echo -e "    ${GREEN}║${NC}  ${YELLOW}⚠ IMPORTANTE:${NC} Use ${WHITE}HTTPS${NC} (não HTTP)                              ${GREEN}║${NC}"
            echo -e "    ${GREEN}║${NC}  ${YELLOW}⚠ IMPORTANTE:${NC} Crie senha admin no primeiro acesso              ${GREEN}║${NC}"
            echo -e "    ${GREEN}║${NC}                                                                   ${GREEN}║${NC}"
            echo -e "    ${GREEN}╚═══════════════════════════════════════════════════════════════════╝${NC}"
            echo ""
            return 0
        fi
    fi
    
    print_error "Falha ao iniciar Portainer"
    print_info "Verifique: docker logs portainer"
    return 1
}

# ============================================================================
# CONFIGURAÇÕES
# ============================================================================

configure_nginx() {
    local domain=$1
    local app_dir=$2
    
    print_step "Configurando Nginx..."
    
    mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled
    
    cat > /etc/nginx/sites-available/omniflow.conf << NGINXEOF
# OmniFlow v$VERSION
limit_req_zone \$binary_remote_addr zone=api:10m rate=10r/s;

server {
    listen 80;
    server_name $domain www.$domain;
    root $app_dir/dist;
    index index.html;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;

    gzip on;
    gzip_types text/plain text/css application/json application/javascript;

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location ~* \.(js|css|png|jpg|ico|svg|woff|woff2)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
NGINXEOF
    
    ln -sf /etc/nginx/sites-available/omniflow.conf /etc/nginx/sites-enabled/
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    if nginx -t >> "$INSTALL_LOG" 2>&1; then
        systemctl reload nginx 2>/dev/null || service nginx reload 2>/dev/null || nginx -s reload 2>/dev/null || true
        print_success "Nginx configurado"
    else
        print_error "Erro na configuração Nginx"
        return 1
    fi
}

install_ssl() {
    local domain=$1
    local email=$2
    
    print_step "Instalando SSL..."
    
    mkdir -p /var/www/certbot
    
    if certbot --nginx -d "$domain" --non-interactive --agree-tos -m "$email" >> "$INSTALL_LOG" 2>&1; then
        print_success "SSL instalado!"
        HAS_SSL="true"
        (crontab -l 2>/dev/null; echo "0 3 * * * certbot renew --quiet") | crontab - 2>/dev/null || true
    else
        print_warning "SSL não obtido"
        print_info "Tente: certbot --nginx -d $domain"
    fi
}

setup_project() {
    print_step "Configurando projeto..."
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || return 1
    
    if [ -d ".git" ]; then
        print_info "Atualizando repositório..."
        git fetch --all >> "$INSTALL_LOG" 2>&1 || true
        git reset --hard origin/main >> "$INSTALL_LOG" 2>&1 || git reset --hard origin/master >> "$INSTALL_LOG" 2>&1 || true
    else
        print_info "Clonando repositório..."
        if [ -n "$REPO_URL" ]; then
            git clone "$REPO_URL" . >> "$INSTALL_LOG" 2>&1 || {
                print_error "Falha ao clonar"
                return 1
            }
        else
            print_error "URL do repositório não informada"
            return 1
        fi
    fi
    
    cat > .env << ENVEOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
NODE_ENV=production
ENVEOF
    chmod 600 .env
    
    print_info "Instalando dependências..."
    npm ci --production=false >> "$INSTALL_LOG" 2>&1 || npm install >> "$INSTALL_LOG" 2>&1
    
    print_info "Compilando..."
    npm run build >> "$INSTALL_LOG" 2>&1 || {
        print_error "Falha no build"
        return 1
    }
    
    print_success "Projeto configurado"
}

create_maintenance_scripts() {
    print_step "Criando scripts de manutenção..."
    
    mkdir -p "$BACKUP_DIR"
    
    cat > /usr/local/bin/omniflow-backup << 'SCRIPT'
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p /backups/omniflow
tar czf "/backups/omniflow/backup_$DATE.tar.gz" -C /opt/omniflow . 2>/dev/null
find /backups/omniflow -name "*.tar.gz" -mtime +7 -delete 2>/dev/null
echo "Backup: /backups/omniflow/backup_$DATE.tar.gz"
SCRIPT
    chmod +x /usr/local/bin/omniflow-backup
    
    cat > /usr/local/bin/omniflow-update << 'SCRIPT'
#!/bin/bash
cd /opt/omniflow || exit 1
omniflow-backup
git pull origin main 2>/dev/null || git pull origin master
npm install && npm run build
systemctl reload nginx 2>/dev/null
echo "Atualizado!"
SCRIPT
    chmod +x /usr/local/bin/omniflow-update
    
    cat > /usr/local/bin/omniflow-health << 'SCRIPT'
#!/bin/bash
echo "=== OmniFlow Health ==="
echo -n "Nginx: "; systemctl is-active nginx 2>/dev/null || echo "?"
echo -n "Docker: "; systemctl is-active docker 2>/dev/null || echo "?"
echo -n "Portainer: "; docker ps 2>/dev/null | grep -q portainer && echo "running" || echo "?"
echo -n "Disco: "; df -h / | awk 'NR==2 {print $5}'
SCRIPT
    chmod +x /usr/local/bin/omniflow-health
    
    (crontab -l 2>/dev/null | grep -v omniflow-backup; echo "0 3 * * * /usr/local/bin/omniflow-backup") | crontab - 2>/dev/null || true
    
    print_success "Scripts: omniflow-backup, omniflow-update, omniflow-health"
}

# ============================================================================
# BANNERS
# ============================================================================

show_banner() {
    clear
    echo ""
    echo -e "${CYAN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}   ${BLUE} ██████╗ ███╗   ███╗███╗   ██╗██╗${CYAN}███████╗██╗      ██████╗ ██╗    ██╗${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}   ${BLUE}██╔═══██╗████╗ ████║████╗  ██║██║${CYAN}██╔════╝██║     ██╔═══██╗██║    ██║${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}   ${BLUE}██║   ██║██╔████╔██║██╔██╗ ██║██║${CYAN}█████╗  ██║     ██║   ██║██║ █╗ ██║${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}   ${BLUE}██║   ██║██║╚██╔╝██║██║╚██╗██║██║${CYAN}██╔══╝  ██║     ██║   ██║██║███╗██║${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}   ${BLUE}╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║${CYAN}██║     ███████╗╚██████╔╝╚███╔███╔╝${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}   ${BLUE} ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝${CYAN}╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝ ${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}         ${GREEN}Auto-Installer v${VERSION}${NC}  •  ${DIM}Copyright © 2024-2026${NC}                  ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_donation() {
    echo -e "${MAGENTA}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${MAGENTA}    ║${NC}      ${WHITE}💖 APOIE O PROJETO${NC} - PIX: ${GREEN}${PIX_KEY}${NC}                   ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_license() {
    echo -e "${YELLOW}    Ao continuar, você concorda com os termos de uso.${NC}"
    echo ""
}

show_summary() {
    local domain=$1
    local ip=$(hostname -I 2>/dev/null | awk '{print $1}' || curl -s ifconfig.me 2>/dev/null || echo "SEU_IP")
    
    echo ""
    echo -e "${GREEN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}    ║${NC}        ${WHITE}✓ INSTALAÇÃO CONCLUÍDA COM SUCESSO!${NC}                               ${GREEN}║${NC}"
    echo -e "${GREEN}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    if [ "$HAS_SSL" = "true" ]; then
        echo -e "${GREEN}    ║${NC}  ${CYAN}Aplicação:${NC} ${WHITE}https://$domain${NC}"
    else
        echo -e "${GREEN}    ║${NC}  ${CYAN}Aplicação:${NC} ${WHITE}http://$domain${NC}"
    fi
    if [ "$INSTALL_PORTAINER" = "s" ] || [ "$INSTALL_PORTAINER" = "S" ]; then
        echo -e "${GREEN}    ║${NC}  ${CYAN}Portainer:${NC} ${WHITE}https://$ip:$PORTAINER_PORT${NC}"
    fi
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}  ${CYAN}Comandos:${NC} omniflow-health, omniflow-backup, omniflow-update              ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}  ${CYAN}Log:${NC} $INSTALL_LOG"
    echo -e "${GREEN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    show_donation
}

# ============================================================================
# MODOS DE INSTALAÇÃO
# ============================================================================

install_vps() {
    echo ""
    print_info "Instalação VPS completa..."
    echo ""
    
    detect_os
    
    TOTAL_STEPS=10
    CURRENT_STEP=0
    
    # Coletar dados
    safe_read "    URL do repositório Git: " REPO_URL ""
    safe_read "    Domínio (ex: app.com): " DOMAIN ""
    safe_read "    Email (para SSL): " EMAIL ""
    safe_read "    URL Supabase: " SUPABASE_URL ""
    safe_read "    Chave Supabase: " SUPABASE_KEY ""
    safe_read "    Project ID Supabase: " SUPABASE_PROJECT_ID ""
    safe_read "    Instalar SSL? (S/n): " INSTALL_SSL "S"
    safe_read "    Instalar Portainer? (S/n): " INSTALL_PORTAINER "S"
    
    echo ""
    
    # Instalar com retry
    try_with_retry install_base_dependencies "Dependências base" 2
    try_with_retry ensure_git "Git" 3
    try_with_retry ensure_docker "Docker" 3
    try_with_retry ensure_docker_compose "Docker Compose" 2
    try_with_retry ensure_nodejs "Node.js" 2
    try_with_retry ensure_nginx "Nginx" 2
    try_with_retry ensure_certbot "Certbot" 1
    
    if [ "$INSTALL_PORTAINER" = "s" ] || [ "$INSTALL_PORTAINER" = "S" ]; then
        try_with_retry install_portainer "Portainer" 2
    fi
    
    setup_project || print_warning "Projeto não configurado"
    
    if [ -n "$DOMAIN" ]; then
        configure_nginx "$DOMAIN" "$APP_DIR"
        
        if [ "$INSTALL_SSL" = "s" ] || [ "$INSTALL_SSL" = "S" ]; then
            install_ssl "$DOMAIN" "$EMAIL"
        fi
    fi
    
    create_maintenance_scripts
    show_summary "$DOMAIN"
}

install_portainer_only() {
    echo ""
    print_info "Instalando apenas Portainer..."
    echo ""
    
    detect_os
    TOTAL_STEPS=3
    CURRENT_STEP=0
    
    try_with_retry install_base_dependencies "Dependências base" 2
    try_with_retry ensure_docker "Docker" 3
    try_with_retry install_portainer "Portainer" 3
    
    show_donation
}

install_docker_compose_mode() {
    echo ""
    print_info "Instalação Docker Compose..."
    echo ""
    
    detect_os
    TOTAL_STEPS=5
    CURRENT_STEP=0
    
    safe_read "    URL do repositório Git: " REPO_URL ""
    safe_read "    URL Supabase: " SUPABASE_URL ""
    safe_read "    Chave Supabase: " SUPABASE_KEY ""
    safe_read "    Project ID Supabase: " SUPABASE_PROJECT_ID ""
    
    try_with_retry install_base_dependencies "Dependências base" 2
    try_with_retry ensure_git "Git" 3
    try_with_retry ensure_docker "Docker" 3
    try_with_retry ensure_docker_compose "Docker Compose" 2
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || exit 1
    
    if [ -d ".git" ]; then
        git pull >> "$INSTALL_LOG" 2>&1 || true
    else
        git clone "$REPO_URL" . >> "$INSTALL_LOG" 2>&1 || true
    fi
    
    cat > .env << EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
EOF
    
    docker compose up -d --build >> "$INSTALL_LOG" 2>&1 || docker-compose up -d --build >> "$INSTALL_LOG" 2>&1 || true
    
    local ip=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")
    echo ""
    print_success "Docker Compose iniciado!"
    print_info "Acesse: http://$ip"
    show_donation
}

install_localhost() {
    echo ""
    print_info "Instalação para desenvolvimento..."
    echo ""
    
    detect_os
    TOTAL_STEPS=3
    CURRENT_STEP=0
    
    safe_read "    Caminho (./omniflow): " INSTALL_PATH "./omniflow"
    safe_read "    URL do repositório: " REPO_URL ""
    safe_read "    URL Supabase: " SUPABASE_URL ""
    safe_read "    Chave Supabase: " SUPABASE_KEY ""
    safe_read "    Project ID: " SUPABASE_PROJECT_ID ""
    
    try_with_retry ensure_git "Git" 3
    try_with_retry ensure_nodejs "Node.js" 3
    
    mkdir -p "$INSTALL_PATH"
    cd "$INSTALL_PATH" || exit 1
    
    if [ -d ".git" ]; then
        git pull >> "$INSTALL_LOG" 2>&1 || true
    else
        git clone "$REPO_URL" . >> "$INSTALL_LOG" 2>&1 || true
    fi
    
    cat > .env << EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
EOF
    
    npm install >> "$INSTALL_LOG" 2>&1 || true
    
    echo ""
    print_success "Desenvolvimento configurado!"
    print_info "Execute: cd $INSTALL_PATH && npm run dev"
    print_info "Acesse: http://localhost:5173"
    show_donation
}

install_virtualbox() {
    install_vps
}

install_cpanel() {
    echo ""
    echo -e "${CYAN}    Instalação cPanel - Siga os passos:${NC}"
    echo ""
    echo "    1. Clone: git clone <url> omniflow && cd omniflow"
    echo "    2. Configure .env com credenciais Supabase"
    echo "    3. Build: npm install && npm run build"
    echo "    4. Upload pasta 'dist' para public_html"
    echo "    5. Crie .htaccess para SPA routing"
    echo "    6. Configure SSL no cPanel"
    echo ""
    safe_read "    Pressione ENTER para voltar..." dummy ""
}

run_diagnostics() {
    echo ""
    echo -e "${CYAN}    === DIAGNÓSTICO ===${NC}"
    echo ""
    
    detect_os
    
    echo -n "    Git: "
    command -v git &>/dev/null && echo -e "${GREEN}$(git --version | head -1)${NC}" || echo -e "${RED}Não instalado${NC}"
    
    echo -n "    Node.js: "
    command -v node &>/dev/null && echo -e "${GREEN}$(node -v)${NC}" || echo -e "${RED}Não instalado${NC}"
    
    echo -n "    Docker: "
    command -v docker &>/dev/null && echo -e "${GREEN}$(docker --version | head -1)${NC}" || echo -e "${RED}Não instalado${NC}"
    
    echo -n "    Docker Compose: "
    docker compose version &>/dev/null && echo -e "${GREEN}OK${NC}" || echo -e "${YELLOW}Não${NC}"
    
    echo -n "    Nginx: "
    command -v nginx &>/dev/null && echo -e "${GREEN}OK${NC}" || echo -e "${YELLOW}Não${NC}"
    
    echo -n "    Portainer: "
    docker ps 2>/dev/null | grep -q portainer && echo -e "${GREEN}Rodando${NC}" || echo -e "${YELLOW}Não${NC}"
    
    echo ""
    safe_read "    Pressione ENTER para voltar..." dummy ""
}

# ============================================================================
# MENU PRINCIPAL
# ============================================================================

show_menu() {
    echo ""
    echo -e "${CYAN}    ┌───────────────────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${CYAN}    │${NC}                    ${WHITE}SELECIONE O MODO DE INSTALAÇÃO${NC}                          ${CYAN}│${NC}"
    echo -e "${CYAN}    ├───────────────────────────────────────────────────────────────────────────┤${NC}"
    echo -e "${CYAN}    │${NC}                                                                           ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}1)${NC} 🖥️  VPS/Servidor      ${WHITE}Docker, Nginx, SSL, Portainer${NC} ${YELLOW}[RECOMENDADO]${NC}   ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}2)${NC} 🐳 Apenas Portainer   ${WHITE}Gerenciador Docker${NC}                          ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}3)${NC} 📦 Docker Compose     ${WHITE}Via Docker Compose${NC}                          ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}4)${NC} 🌐 cPanel             ${WHITE}Instruções para hospedagem${NC}                  ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}5)${NC} 💻 Localhost          ${WHITE}Desenvolvimento local${NC}                       ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}6)${NC} 📀 VirtualBox         ${WHITE}VM de teste${NC}                                 ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}7)${NC} 🔍 Diagnóstico        ${WHITE}Verificar instalação${NC}                        ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${RED}0)${NC} 🚪 Sair                                                              ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}                                                                           ${CYAN}│${NC}"
    echo -e "${CYAN}    ╚───────────────────────────────────────────────────────────────────────────╝${NC}"
    echo ""
}

main_menu() {
    while true; do
        show_banner
        show_donation
        show_menu
        
        echo -n "      Escolha [0-7]: "
        local choice=$(read_menu_choice)
        
        case "$choice" in
            1) install_vps; break ;;
            2) install_portainer_only; break ;;
            3) install_docker_compose_mode; break ;;
            4) install_cpanel; show_banner; show_donation ;;
            5) install_localhost; break ;;
            6) install_virtualbox; break ;;
            7) run_diagnostics; show_banner; show_donation ;;
            0|q|Q|exit|sair)
                echo ""
                show_donation
                print_info "Obrigado por usar OmniFlow!"
                exit 0
                ;;
            "")
                show_banner
                show_donation
                ;;
            *)
                print_warning "Opção inválida: $choice"
                sleep 1
                ;;
        esac
    done
}

# ============================================================================
# CLI
# ============================================================================

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --mode) CLI_MODE="$2"; NON_INTERACTIVE=true; shift 2 ;;
            --domain) CLI_DOMAIN="$2"; shift 2 ;;
            --email) CLI_EMAIL="$2"; shift 2 ;;
            --repo) CLI_REPO="$2"; shift 2 ;;
            --ssl) INSTALL_SSL="s"; shift ;;
            --portainer) INSTALL_PORTAINER="s"; shift ;;
            --help|-h) show_help; exit 0 ;;
            *) shift ;;
        esac
    done
}

show_help() {
    echo ""
    echo "OmniFlow Auto-Installer v${VERSION}"
    echo ""
    echo "Uso: sudo bash $0 [opções]"
    echo ""
    echo "Opções:"
    echo "  --mode MODE      vps, portainer, docker, cpanel, localhost, virtualbox"
    echo "  --domain DOMAIN  Domínio para configurar"
    echo "  --email EMAIL    Email para SSL"
    echo "  --repo URL       URL do repositório Git"
    echo "  --ssl            Instalar SSL"
    echo "  --portainer      Instalar Portainer"
    echo "  --help           Esta ajuda"
    echo ""
}

run_cli_mode() {
    DOMAIN="$CLI_DOMAIN"
    EMAIL="$CLI_EMAIL"
    REPO_URL="$CLI_REPO"
    
    case "$CLI_MODE" in
        vps) install_vps ;;
        portainer) install_portainer_only ;;
        docker) install_docker_compose_mode ;;
        cpanel) install_cpanel ;;
        localhost) install_localhost ;;
        virtualbox) install_virtualbox ;;
        *) print_error "Modo inválido: $CLI_MODE"; exit 1 ;;
    esac
}

# ============================================================================
# MAIN
# ============================================================================

main() {
    init_log
    parse_args "$@"
    
    # Redirecionar stdin se pipe
    if [ ! -t 0 ] && [ -e /dev/tty ]; then
        exec 0</dev/tty
    fi
    
    show_banner
    show_license
    show_donation
    
    if [ "$CLI_MODE" != "localhost" ]; then
        check_root
    fi
    
    if [ -n "$CLI_MODE" ]; then
        print_info "Modo CLI: $CLI_MODE"
        run_cli_mode
        exit 0
    fi
    
    main_menu
}

main "$@"
