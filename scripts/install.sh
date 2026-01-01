#!/bin/bash
#===============================================================================
# OmniFlow Connect Pay - Instalador Simplificado v8.2.0
# Copyright © 2024-2026 - Todos os direitos reservados
#===============================================================================

set -e

# Versão
VERSION="8.2.0"
APP_DIR="/opt/omniflow"
LOG_FILE="/var/log/omniflow-install.log"
NODE_VERSION="20"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

#===============================================================================
# FUNÇÕES DE UTILIDADE
#===============================================================================

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$LOG_FILE"; }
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

#===============================================================================
# AVISOS
#===============================================================================

show_license_warning() {
    echo -e "\n    ${RED}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}                   ${WHITE}AVISO LEGAL IMPORTANTE${NC}                       ${RED}║${NC}"
    echo -e "    ${RED}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${RED}║${NC}  Este software é protegido por direitos autorais.             ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${YELLOW}É PROIBIDO:${NC}                                                  ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Uso comercial sem licença válida                            ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Distribuição não autorizada (pirataria)                     ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Modificação para remoção de créditos                        ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Violações sujeitas à Lei 9.609/98.                            ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${WHITE}Copyright © 2024-2026 - Todos os direitos reservados${NC}          ${RED}║${NC}"
    echo -e "    ${RED}╚════════════════════════════════════════════════════════════════╝${NC}\n"
    sleep 2
}

show_donation() {
    echo -e "\n    ${GREEN}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}                   ${WHITE}APOIE O PROJETO OMNIFLOW${NC}                     ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}  Se este projeto foi útil, considere fazer uma doação!        ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}══════════════════════════════════════════════════════${NC}        ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}           PIX (CPF): 04646947285${NC}                             ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}══════════════════════════════════════════════════════${NC}        ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █▀▀▀▀▀█ ▄▄▄▄▄ █▀▀▀▀▀█                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █ ███ █ █▄▄▄█ █ ███ █                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █ ▀▀▀ █ ▀▀▀▀▀ █ ▀▀▀ █                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       ▀▀▀▀▀▀▀ █ █ █ ▀▀▀▀▀▀▀                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${YELLOW}Qualquer valor ajuda a manter o projeto ativo!${NC}               ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚════════════════════════════════════════════════════════════════╝${NC}\n"
}

show_banner() {
    clear
    echo -e "${CYAN}"
    echo '    ╔═══════════════════════════════════════════════════════════════╗'
    echo '    ║     ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗  ║'
    echo '    ║    ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗ ║'
    echo '    ║    ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║ ║'
    echo '    ║    ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║ ║'
    echo '    ║    ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝ ║'
    echo '    ║     ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ║'
    echo '    ║              CONNECT PAY - Instalador v8.2.0                  ║'
    echo '    ╚═══════════════════════════════════════════════════════════════╝'
    echo -e "${NC}\n"
}

#===============================================================================
# VERIFICAÇÕES
#===============================================================================

check_root() {
    if [ "$EUID" -ne 0 ]; then
        print_error "Execute como root: sudo $0"
        exit 1
    fi
}

detect_os() {
    if [ -f /etc/os-release ]; then
        OS=$(grep -E "^ID=" /etc/os-release | cut -d'=' -f2 | tr -d '"')
        OS_VERSION=$(grep -E "^VERSION_ID=" /etc/os-release | cut -d'=' -f2 | tr -d '"')
    else
        print_error "Sistema operacional não suportado"
        exit 1
    fi
    print_success "Detectado: $OS $OS_VERSION"
}

#===============================================================================
# INSTALAÇÃO
#===============================================================================

ensure_docker() {
    print_step "Verificando Docker"
    
    if command -v docker &>/dev/null; then
        print_success "Docker: $(docker --version)"
        return 0
    fi
    
    print_info "Instalando Docker..."
    curl -fsSL https://get.docker.com | bash >> "$LOG_FILE" 2>&1
    systemctl enable docker >> "$LOG_FILE" 2>&1
    systemctl start docker >> "$LOG_FILE" 2>&1
    
    print_success "Docker instalado"
}

ensure_docker_compose() {
    print_step "Verificando Docker Compose"
    
    if docker compose version &>/dev/null; then
        print_success "Docker Compose: $(docker compose version)"
        return 0
    fi
    
    if command -v docker-compose &>/dev/null; then
        print_success "Docker Compose: $(docker-compose --version)"
        return 0
    fi
    
    print_info "Instalando Docker Compose..."
    mkdir -p /usr/local/lib/docker/cli-plugins
    curl -SL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)" \
        -o /usr/local/lib/docker/cli-plugins/docker-compose >> "$LOG_FILE" 2>&1
    chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
    
    print_success "Docker Compose instalado"
}

ensure_git() {
    if ! command -v git &>/dev/null; then
        print_step "Instalando Git"
        apt-get update -y >> "$LOG_FILE" 2>&1
        apt-get install -y git >> "$LOG_FILE" 2>&1
    fi
    print_success "Git: $(git --version)"
}

setup_project() {
    print_step "Configurando projeto"
    
    if [ -d "$APP_DIR/.git" ]; then
        print_info "Atualizando repositório existente..."
        cd "$APP_DIR"
        git fetch origin >> "$LOG_FILE" 2>&1
        git reset --hard origin/main >> "$LOG_FILE" 2>&1 || git reset --hard origin/master >> "$LOG_FILE" 2>&1
    else
        print_info "Clonando repositório..."
        local repo_url=$(safe_read "URL do repositório" "https://github.com/aginfranco/omniflow-connect-pay.git")
        rm -rf "$APP_DIR" 2>/dev/null
        git clone "$repo_url" "$APP_DIR" >> "$LOG_FILE" 2>&1
    fi
    
    print_success "Projeto configurado"
}

setup_env() {
    print_step "Configurando ambiente"
    
    cd "$APP_DIR"
    
    if [ ! -f ".env" ]; then
        if [ -f ".env.example" ]; then
            cp .env.example .env
        else
            cat > .env << 'EOF'
NODE_ENV=production
PORT=3000
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
EOF
        fi
        print_warning "Configure as variáveis em $APP_DIR/.env"
    fi
    
    print_success "Arquivo .env configurado"
}

start_application() {
    print_step "Iniciando aplicação"
    
    cd "$APP_DIR"
    
    docker compose down >> "$LOG_FILE" 2>&1 || true
    
    if docker compose up -d --build >> "$LOG_FILE" 2>&1; then
        sleep 10
        
        if docker compose ps | grep -q "Up"; then
            print_success "Aplicação iniciada com sucesso"
            return 0
        fi
    fi
    
    print_error "Falha ao iniciar. Verifique: docker compose logs"
    return 1
}

show_success() {
    local ip=$(curl -s ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo -e "\n    ${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}              ${WHITE}INSTALAÇÃO CONCLUÍDA!${NC}                            ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠═══════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}  Acesse: ${CYAN}http://$ip${NC}                                   ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  Comandos úteis:                                              ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}docker compose logs -f${NC}  - Ver logs                       ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}docker compose restart${NC}  - Reiniciar                      ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${YELLOW}docker compose down${NC}     - Parar                          ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}\n"
    
    show_donation
}

#===============================================================================
# MAIN
#===============================================================================

main() {
    mkdir -p "$(dirname "$LOG_FILE")"
    echo "=== OmniFlow Install - $(date) ===" > "$LOG_FILE"
    
    show_license_warning
    show_donation
    show_banner
    
    check_root
    detect_os
    
    ensure_docker
    ensure_docker_compose
    ensure_git
    setup_project
    setup_env
    start_application
    
    show_success
}

main "$@"
