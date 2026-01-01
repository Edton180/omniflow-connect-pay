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
#   Simple Installation Script v7.0.0                                                 #
#   Copyright © 2024-2026 - Todos os direitos reservados                              #
#                                                                                     #
#   Suporta execução via pipe: curl ... | sudo bash                                   #
#                                                                                     #
#######################################################################################

# NÃO usar set -e pois causa problemas com comandos opcionais
# set -e  # REMOVIDO

# ========================================
# CORES E VARIÁVEIS GLOBAIS
# ========================================
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

APP_DIR="/opt/omniflow"
LOG_FILE="/tmp/omniflow-simple-install-$$.log"
MAX_RETRIES=3

# ========================================
# DETECÇÃO DE PIPE E TTY
# ========================================
if [ ! -t 0 ] && [ -e /dev/tty ]; then
    exec 0</dev/tty
fi

# ========================================
# FUNÇÕES UTILITÁRIAS
# ========================================
print_success() { echo -e "${GREEN}✓${NC} $1"; }
print_error() { echo -e "${RED}✗${NC} $1"; }
print_warning() { echo -e "${YELLOW}⚠${NC} $1"; }
print_info() { echo -e "${CYAN}ℹ${NC} $1"; }
print_step() { echo -e "${BLUE}▶${NC} $1"; }

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$LOG_FILE"
}

# Função de leitura segura
safe_read() {
    local prompt=$1
    local var_name=$2
    local default=$3
    
    echo -n -e "$prompt"
    
    if [ -t 0 ]; then
        read -r input
    elif [ -e /dev/tty ]; then
        read -r input < /dev/tty
    else
        input="$default"
    fi
    
    eval "$var_name=\"\${input:-\$default}\""
}

# ========================================
# BANNER
# ========================================
show_banner() {
    clear
    echo ""
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}   ${WHITE}██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ██╗    ██╗${NC}    ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}   ${WHITE}██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗██║    ██║${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}   ${WHITE}██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║██║ █╗ ██║${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}   ${WHITE}██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║██║███╗██║${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}   ${WHITE}╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝╚███╔███╔╝${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}   ${WHITE} ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝ ${NC}   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}             ${GREEN}Simple Installation Script v7.0.0${NC}                            ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}             ${YELLOW}Instalação Rápida via Docker${NC}                                  ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# ========================================
# VERIFICAÇÕES INICIAIS
# ========================================
check_root() {
    if [[ $EUID -ne 0 ]]; then
        print_error "Este script precisa ser executado como root"
        print_info "Use: sudo bash $0"
        exit 1
    fi
    print_success "Executando como root"
}

detect_os() {
    print_step "Detectando sistema operacional..."
    
    if [[ -f /etc/os-release ]]; then
        # Ler variáveis sem usar source (evita conflito com readonly)
        OS=$(grep -E "^ID=" /etc/os-release | head -1 | cut -d= -f2 | tr -d '"' | tr '[:upper:]' '[:lower:]')
        OS_VERSION=$(grep -E "^VERSION_ID=" /etc/os-release | head -1 | cut -d= -f2 | tr -d '"')
        PRETTY_NAME=$(grep -E "^PRETTY_NAME=" /etc/os-release | head -1 | cut -d= -f2 | tr -d '"')
    else
        print_error "Não foi possível detectar o sistema operacional"
        exit 1
    fi
    
    print_success "Sistema detectado: $PRETTY_NAME"
    log "OS: $OS, Version: $OS_VERSION"
}

# ========================================
# INSTALAÇÃO DE DEPENDÊNCIAS
# ========================================
install_with_retry() {
    local func_name=$1
    local max_attempts=${2:-$MAX_RETRIES}
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        if [ $attempt -gt 1 ]; then
            print_info "Tentativa $attempt de $max_attempts..."
        fi
        
        if $func_name; then
            return 0
        fi
        
        if [ $attempt -lt $max_attempts ]; then
            print_warning "Falhou. Tentando novamente em 3 segundos..."
            sleep 3
        fi
        
        ((attempt++))
    done
    
    return 1
}

ensure_docker() {
    if command -v docker &> /dev/null; then
        print_success "Docker já instalado: $(docker --version | head -1)"
        return 0
    fi
    
    print_step "Instalando Docker..."
    log "Instalando Docker..."
    
    # Usar script oficial do Docker (mais confiável)
    if curl -fsSL https://get.docker.com -o /tmp/get-docker.sh 2>/dev/null; then
        sh /tmp/get-docker.sh >> "$LOG_FILE" 2>&1
        rm -f /tmp/get-docker.sh
        
        # Iniciar e habilitar Docker
        systemctl start docker 2>/dev/null || service docker start 2>/dev/null || true
        systemctl enable docker 2>/dev/null || true
        
        if command -v docker &> /dev/null; then
            print_success "Docker instalado: $(docker --version | head -1)"
            return 0
        fi
    fi
    
    # Fallback: método tradicional
    print_info "Tentando método alternativo..."
    
    case "$OS" in
        ubuntu|debian)
            export DEBIAN_FRONTEND=noninteractive
            apt-get update -y >> "$LOG_FILE" 2>&1
            apt-get install -y ca-certificates curl gnupg lsb-release >> "$LOG_FILE" 2>&1
            
            mkdir -p /etc/apt/keyrings
            curl -fsSL "https://download.docker.com/linux/$OS/gpg" 2>/dev/null | gpg --dearmor -o /etc/apt/keyrings/docker.gpg 2>/dev/null
            
            echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/$OS $(lsb_release -cs 2>/dev/null || echo 'stable') stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null
            
            apt-get update -y >> "$LOG_FILE" 2>&1
            apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin >> "$LOG_FILE" 2>&1
            ;;
        centos|rhel|almalinux|rocky)
            yum install -y yum-utils >> "$LOG_FILE" 2>&1 || dnf install -y yum-utils >> "$LOG_FILE" 2>&1
            yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo 2>/dev/null
            yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin >> "$LOG_FILE" 2>&1 || \
            dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin >> "$LOG_FILE" 2>&1
            systemctl start docker
            systemctl enable docker
            ;;
        fedora)
            dnf install -y dnf-plugins-core >> "$LOG_FILE" 2>&1
            dnf config-manager --add-repo https://download.docker.com/linux/fedora/docker-ce.repo 2>/dev/null
            dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin >> "$LOG_FILE" 2>&1
            systemctl start docker
            systemctl enable docker
            ;;
        *)
            print_error "Sistema não suportado: $OS"
            return 1
            ;;
    esac
    
    if command -v docker &> /dev/null; then
        print_success "Docker instalado com sucesso"
        return 0
    fi
    
    print_error "Falha ao instalar Docker"
    print_info "Instale manualmente: curl -fsSL https://get.docker.com | sh"
    return 1
}

ensure_docker_compose() {
    # Docker Compose v2 (plugin)
    if docker compose version &> /dev/null; then
        print_success "Docker Compose v2 disponível"
        return 0
    fi
    
    # Docker Compose v1 (standalone)
    if command -v docker-compose &> /dev/null; then
        print_success "Docker Compose v1: $(docker-compose --version | head -1)"
        return 0
    fi
    
    print_step "Instalando Docker Compose standalone..."
    
    local COMPOSE_VERSION
    COMPOSE_VERSION=$(curl -s https://api.github.com/repos/docker/compose/releases/latest 2>/dev/null | grep '"tag_name"' | cut -d'"' -f4)
    
    if [ -z "$COMPOSE_VERSION" ]; then
        COMPOSE_VERSION="v2.24.0"
    fi
    
    if curl -L "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose 2>/dev/null; then
        chmod +x /usr/local/bin/docker-compose
        print_success "Docker Compose instalado"
        return 0
    fi
    
    print_warning "Não foi possível instalar Docker Compose standalone"
    return 1
}

ensure_git() {
    if command -v git &> /dev/null; then
        print_success "Git já instalado: $(git --version | head -1)"
        return 0
    fi
    
    print_step "Instalando Git..."
    
    case "$OS" in
        ubuntu|debian)
            export DEBIAN_FRONTEND=noninteractive
            apt-get update -y >> "$LOG_FILE" 2>&1
            apt-get install -y git >> "$LOG_FILE" 2>&1
            ;;
        centos|rhel|almalinux|rocky)
            yum install -y git >> "$LOG_FILE" 2>&1 || dnf install -y git >> "$LOG_FILE" 2>&1
            ;;
        fedora)
            dnf install -y git >> "$LOG_FILE" 2>&1
            ;;
    esac
    
    if command -v git &> /dev/null; then
        print_success "Git instalado: $(git --version | head -1)"
        return 0
    fi
    
    print_error "Falha ao instalar Git"
    return 1
}

# ========================================
# CONFIGURAÇÃO DO PROJETO
# ========================================
setup_project() {
    print_step "Configurando diretório do projeto: $APP_DIR"
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || exit 1
    
    if [[ -d ".git" ]]; then
        print_info "Repositório existente encontrado, atualizando..."
        git pull 2>/dev/null || print_warning "Não foi possível atualizar (pode estar offline)"
    else
        echo ""
        safe_read "${YELLOW}Digite a URL do seu repositório Git:${NC} " REPO_URL ""
        
        if [[ -z "$REPO_URL" ]]; then
            print_error "URL do repositório é obrigatória"
            exit 1
        fi
        
        if ! git clone "$REPO_URL" . 2>/dev/null; then
            print_error "Falha ao clonar repositório"
            print_info "Verifique se a URL está correta e você tem acesso"
            exit 1
        fi
    fi
    
    print_success "Repositório configurado"
}

setup_env() {
    print_step "Configurando variáveis de ambiente..."
    
    if [[ -f ".env" ]]; then
        print_info "Arquivo .env já existe"
        return 0
    fi
    
    echo ""
    echo -e "${YELLOW}Configure suas credenciais do Supabase:${NC}"
    echo ""
    
    safe_read "Supabase URL: " SUPABASE_URL ""
    safe_read "Supabase Publishable Key: " SUPABASE_KEY ""
    safe_read "Supabase Project ID: " SUPABASE_PROJECT_ID ""
    
    cat > .env << EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
EOF
    
    chmod 600 .env
    print_success "Arquivo .env criado"
}

# ========================================
# BUILD E START
# ========================================
start_application() {
    print_step "Iniciando containers Docker..."
    
    # Determinar comando do docker compose
    local COMPOSE_CMD
    if docker compose version &> /dev/null; then
        COMPOSE_CMD="docker compose"
    else
        COMPOSE_CMD="docker-compose"
    fi
    
    # Parar containers existentes
    $COMPOSE_CMD down 2>/dev/null || true
    
    # Build e start
    if ! $COMPOSE_CMD up -d --build 2>&1 | tee -a "$LOG_FILE"; then
        print_error "Falha ao iniciar containers"
        print_info "Verifique os logs: $COMPOSE_CMD logs"
        print_info "Log de instalação: $LOG_FILE"
        exit 1
    fi
    
    # Aguardar inicialização
    print_info "Aguardando aplicação iniciar..."
    sleep 10
    
    # Verificar status
    if $COMPOSE_CMD ps 2>/dev/null | grep -q "Up\|running"; then
        return 0
    fi
    
    print_error "Aplicação não iniciou corretamente"
    print_info "Verifique os logs: $COMPOSE_CMD logs"
    return 1
}

# ========================================
# CONCLUSÃO
# ========================================
show_success() {
    local IP_ADDRESS
    IP_ADDRESS=$(hostname -I 2>/dev/null | awk '{print $1}' || curl -s ifconfig.me 2>/dev/null || echo "localhost")
    
    echo ""
    echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}              ${WHITE}✓ INSTALAÇÃO CONCLUÍDA COM SUCESSO!${NC}                          ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}🌐 Acesse:${NC} ${WHITE}http://$IP_ADDRESS${NC}                                          ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${YELLOW}Comandos Úteis:${NC}                                                         ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    docker compose logs -f    # Ver logs                                   ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    docker compose stop       # Parar                                      ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    docker compose start      # Iniciar                                    ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    docker compose restart    # Reiniciar                                  ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${YELLOW}Para atualizar:${NC}                                                         ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    cd $APP_DIR && git pull && docker compose up -d --build       ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# ========================================
# MAIN
# ========================================
main() {
    show_banner
    check_root
    detect_os
    
    echo ""
    print_step "Instalando dependências..."
    
    install_with_retry ensure_git 2 || {
        print_error "Git é necessário para continuar"
        exit 1
    }
    
    install_with_retry ensure_docker 3 || {
        print_error "Docker é necessário para continuar"
        exit 1
    }
    
    install_with_retry ensure_docker_compose 2 || true
    
    echo ""
    setup_project
    setup_env
    
    echo ""
    if start_application; then
        show_success
    else
        exit 1
    fi
}

# Executar
main "$@"
