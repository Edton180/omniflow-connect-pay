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
#   Script de Instalação Automática Profissional v5.0.0                               #
#   Desenvolvido com ❤️ para a comunidade                                             #
#                                                                                     #
#   Copyright © 2024-2026 - Todos os direitos reservados                              #
#                                                                                     #
#   Suporte: Ubuntu, Debian, CentOS, RHEL, Fedora, AlmaLinux, Rocky Linux             #
#                                                                                     #
#   MODOS DE EXECUÇÃO:                                                                #
#   • Via pipe: curl -sSL URL/bootstrap.sh | sudo bash                                #
#   • Direto: sudo bash scripts/auto-install.sh                                       #
#   • CLI: sudo bash auto-install.sh --mode vps --domain x.com --ssl                  #
#                                                                                     #
#######################################################################################

# NÃO usar set -e - causa problemas com menus interativos

# ============================================================================
# CONFIGURAÇÕES E CONSTANTES
# ============================================================================

readonly VERSION="5.0.0"
readonly AUTHOR="Desenvolvedor OmniFlow"
readonly COPYRIGHT="2024-2026"
readonly PIX_KEY="04646947285"
readonly MIN_RAM_MB=1024
readonly MIN_DISK_GB=10
readonly MIN_CPU_CORES=1
readonly APP_DIR="/opt/omniflow"
readonly LOG_FILE="/var/log/omniflow-install.log"
readonly BACKUP_DIR="/backups/omniflow"
readonly PORTAINER_PORT=9443

# Cores para output (ANSI)
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
BOLD='\033[1m'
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

# Argumentos CLI
CLI_MODE=""
CLI_DOMAIN=""
CLI_EMAIL=""
CLI_REPO=""
CLI_SSL="n"
CLI_PORTAINER="n"
NON_INTERACTIVE=false

# ============================================================================
# FUNÇÕES DE INPUT E CLI
# ============================================================================

# Função para ler input de forma segura (suporta pipe e terminal)
safe_read() {
    local prompt="$1"
    local var_name="$2"
    local default="$3"
    
    if [ "$NON_INTERACTIVE" = true ]; then
        eval "$var_name=\"\$default\""
        return 0
    fi
    
    echo -n "$prompt"
    
    if [ -e /dev/tty ]; then
        if read -r REPLY < /dev/tty 2>/dev/null; then
            :
        else
            REPLY=""
        fi
    else
        read -r REPLY || REPLY=""
    fi
    
    if [[ -z "$REPLY" ]] && [[ -n "$default" ]]; then
        REPLY="$default"
    fi
    
    eval "$var_name=\"\$REPLY\""
}

# Parser de argumentos CLI
parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --mode)
                CLI_MODE="$2"
                NON_INTERACTIVE=true
                shift 2
                ;;
            --domain)
                CLI_DOMAIN="$2"
                shift 2
                ;;
            --email)
                CLI_EMAIL="$2"
                shift 2
                ;;
            --repo)
                CLI_REPO="$2"
                shift 2
                ;;
            --ssl)
                CLI_SSL="s"
                shift
                ;;
            --portainer)
                CLI_PORTAINER="s"
                shift
                ;;
            --no-interactive)
                NON_INTERACTIVE=true
                shift
                ;;
            --help|-h)
                show_help
                exit 0
                ;;
            *)
                print_warning "Argumento desconhecido: $1"
                shift
                ;;
        esac
    done
}

# Mostrar ajuda
show_help() {
    echo ""
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║${NC}  ${WHITE}OmniFlow Auto-Installer v${VERSION}${NC}                                            ${CYAN}║${NC}"
    echo -e "${CYAN}╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}  ${YELLOW}USO:${NC}                                                                      ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    sudo bash auto-install.sh [OPÇÕES]                                    ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}  ${YELLOW}OPÇÕES:${NC}                                                                   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --mode MODE      Modo: vps, portainer, docker, cpanel, localhost      ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --domain DOMAIN  Domínio para configuração                            ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --email EMAIL    Email para certificados SSL                          ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --repo URL       URL do repositório Git                               ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --ssl            Instalar certificado SSL                             ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --portainer      Instalar Portainer                                   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --no-interactive Modo não-interativo                                  ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    --help, -h       Mostrar esta ajuda                                   ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}  ${YELLOW}EXEMPLOS:${NC}                                                                 ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    sudo bash auto-install.sh                                             ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    sudo bash auto-install.sh --mode vps --domain app.com --ssl           ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}    curl -sSL URL | sudo bash                                             ${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# ============================================================================
# FUNÇÕES DE UTILIDADE E LOG
# ============================================================================

log() {
    local msg="[$(date '+%Y-%m-%d %H:%M:%S')] $1"
    echo "$msg" >> "$LOG_FILE" 2>/dev/null || true
}

print_success() {
    echo -e "${GREEN}  ✓ $1${NC}"
    log "SUCCESS: $1"
}

print_error() {
    echo -e "${RED}  ✗ $1${NC}"
    log "ERROR: $1"
}

print_warning() {
    echo -e "${YELLOW}  ⚠ $1${NC}"
    log "WARNING: $1"
}

print_info() {
    echo -e "${BLUE}  ℹ $1${NC}"
    log "INFO: $1"
}

print_step() {
    echo -e "${CYAN}  ▶ $1${NC}"
    log "STEP: $1"
}

# ============================================================================
# BANNERS E MENSAGENS VISUAIS
# ============================================================================

# Banner ASCII Art Profissional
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
    echo -e "${CYAN}    ║${NC}              ${WHITE}✦ Plataforma Omnichannel Profissional ✦${NC}                       ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}         ${GREEN}Instalador Automático v${VERSION}${NC}  •  ${DIM}Copyright © ${COPYRIGHT}${NC}         ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# Aviso de Licença e Anti-Pirataria
show_license_warning() {
    echo -e "${YELLOW}    ┌───────────────────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}  ${RED}⚠  AVISO LEGAL - TERMOS DE USO E LICENCIAMENTO${NC}                            ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    ├───────────────────────────────────────────────────────────────────────────┤${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}  Este software é ${WHITE}propriedade intelectual${NC} protegida por lei.                ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}  ${WHITE}É EXPRESSAMENTE PROIBIDO:${NC}                                                  ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    ${RED}✗${NC} Uso comercial sem licença válida adquirida                             ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    ${RED}✗${NC} Redistribuição, revenda ou sublicenciamento não autorizado             ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    ${RED}✗${NC} Remoção de créditos, marcas ou identificação do desenvolvedor          ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    ${RED}✗${NC} Engenharia reversa, descompilação ou modificação para cópia            ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    ${RED}✗${NC} Pirataria ou distribuição ilegal em qualquer formato                   ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    ├───────────────────────────────────────────────────────────────────────────┤${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}  ${GREEN}Ao continuar, você declara que concorda com os termos de uso.${NC}              ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}  Violações estão sujeitas às penalidades previstas nas leis:              ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    • ${WHITE}Lei 9.609/98${NC} - Proteção da Propriedade Intelectual de Software       ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    • ${WHITE}Lei 9.610/98${NC} - Direitos Autorais                                      ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}    • ${WHITE}Lei 12.737/12${NC} - Crimes Cibernéticos (Lei Carolina Dieckmann)          ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}  ${DIM}Penas podem incluir multa e reclusão de até 4 anos.${NC}                       ${YELLOW}│${NC}"
    echo -e "${YELLOW}    │${NC}                                                                           ${YELLOW}│${NC}"
    echo -e "${YELLOW}    └───────────────────────────────────────────────────────────────────────────┘${NC}"
    echo ""
}

# Mensagem de Doação Pix com QR Code ASCII
show_donation_message() {
    echo ""
    echo -e "${MAGENTA}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      ${WHITE}💖  APOIE O DESENVOLVEDOR - SUA CONTRIBUIÇÃO FAZ A DIFERENÇA!  💖${NC}      ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      Se este projeto te ajudou de alguma forma, considere fazer uma       ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      doação via Pix. Cada contribuição, por menor que seja, ajuda a       ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      manter o projeto ativo, com atualizações e novas funcionalidades!    ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}┌─────────────────────┐${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}│${NC} ${WHITE}█▀▀▀▀▀█ ▄▄▄▄ █▀▀▀▀▀█${NC} ${CYAN}│${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}│${NC} ${WHITE}█ ███ █ █▄█▄ █ ███ █${NC} ${CYAN}│${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}│${NC} ${WHITE}█ ▀▀▀ █ ▀▄▄▀ █ ▀▀▀ █${NC} ${CYAN}│${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}│${NC} ${WHITE}▀▀▀▀▀▀▀ █ █▀ ▀▀▀▀▀▀▀${NC} ${CYAN}│${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}│${NC} ${WHITE}▄▄▄▄▄▄▄ ▀▄▄▀ ▄▄▄▄▄▄▄${NC} ${CYAN}│${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}│${NC} ${WHITE}█▄▄▄▄▄█ ▄█▄█ █▄▄▄▄▄█${NC} ${CYAN}│${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                      ${CYAN}└─────────────────────┘${NC}                              ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                  ${GREEN}📱 CHAVE PIX (CPF):${NC} ${WHITE}${BOLD}$PIX_KEY${NC}                          ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      ${GREEN}✓${NC} Escaneie o QR Code acima ou copie a chave Pix                       ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      ${GREEN}✓${NC} Qualquer valor é muito bem-vindo e valorizado                       ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}      ${GREEN}✓${NC} Sua contribuição mantém este projeto vivo                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}               ${WHITE}Muito obrigado pelo seu apoio! 🙏❤️${NC}                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ║${NC}                                                                           ${MAGENTA}║${NC}"
    echo -e "${MAGENTA}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# Mensagem de saída com doação
show_exit_message() {
    echo ""
    echo -e "${CYAN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                ${WHITE}Obrigado por usar o OmniFlow! 👋${NC}                              ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}      Se você gostou do projeto, considere apoiar com um Pix:              ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                  ${GREEN}📱 Chave Pix (CPF):${NC} ${WHITE}${BOLD}$PIX_KEY${NC}                          ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}      ${DIM}Sua contribuição ajuda a manter o projeto atualizado!${NC}                ${CYAN}║${NC}"
    echo -e "${CYAN}    ║${NC}                                                                           ${CYAN}║${NC}"
    echo -e "${CYAN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# ============================================================================
# VERIFICAÇÕES DO SISTEMA
# ============================================================================

check_root() {
    if [ "$EUID" -ne 0 ]; then 
        print_error "Por favor, execute como root (use sudo)"
        echo ""
        echo "    Uso correto:"
        echo "      sudo bash $0"
        echo "      ou"
        echo "      curl -sSL URL | sudo bash"
        exit 1
    fi
}

detect_os() {
    if [ -f /etc/os-release ]; then
        . /etc/os-release
        OS=$ID
        OS_VERSION=$VERSION_ID
        PRETTY_NAME=$PRETTY_NAME
    elif [ -f /etc/redhat-release ]; then
        OS="centos"
        OS_VERSION=$(cat /etc/redhat-release | grep -oE '[0-9]+' | head -1)
        PRETTY_NAME="CentOS $OS_VERSION"
    else
        print_error "Sistema operacional não detectado"
        exit 1
    fi
    
    case $OS in
        ubuntu|debian|centos|rhel|fedora|almalinux|rocky)
            print_success "Sistema detectado: $PRETTY_NAME"
            ;;
        *)
            print_error "Sistema operacional '$OS' não é suportado"
            print_info "Sistemas suportados: Ubuntu, Debian, CentOS, RHEL, Fedora, AlmaLinux, Rocky Linux"
            exit 1
            ;;
    esac
}

check_ram() {
    local total_ram_kb total_ram_mb
    total_ram_kb=$(grep MemTotal /proc/meminfo | awk '{print $2}')
    total_ram_mb=$((total_ram_kb / 1024))
    
    if [ "$total_ram_mb" -lt "$MIN_RAM_MB" ]; then
        print_warning "RAM: ${total_ram_mb}MB (recomendado: ${MIN_RAM_MB}MB)"
    else
        print_success "RAM: ${total_ram_mb}MB"
    fi
}

check_disk() {
    local available_gb
    available_gb=$(df -BG / | awk 'NR==2 {print $4}' | sed 's/G//')
    
    if [ "$available_gb" -lt "$MIN_DISK_GB" ]; then
        print_warning "Disco: ${available_gb}GB (recomendado: ${MIN_DISK_GB}GB)"
    else
        print_success "Disco disponível: ${available_gb}GB"
    fi
}

check_cpu() {
    local cpu_cores
    cpu_cores=$(nproc 2>/dev/null || echo 1)
    print_success "CPU cores: $cpu_cores"
}

check_network() {
    if ping -c 1 -W 5 google.com &> /dev/null || ping -c 1 -W 5 8.8.8.8 &> /dev/null; then
        print_success "Conexão com internet OK"
    else
        print_warning "Sem conexão com a internet"
    fi
}

run_system_checks() {
    print_step "Verificando requisitos do sistema..."
    echo ""
    
    detect_os
    check_ram
    check_disk
    check_cpu
    check_network
    
    echo ""
    print_success "Verificações concluídas!"
    echo ""
}

# ============================================================================
# INSTALAÇÃO DE COMPONENTES
# ============================================================================

install_dependencies() {
    print_step "Instalando dependências do sistema..."
    
    case $OS in
        ubuntu|debian)
            export DEBIAN_FRONTEND=noninteractive
            apt-get update -qq
            apt-get install -y -qq curl wget git software-properties-common \
                ca-certificates apt-transport-https gnupg lsb-release \
                openssl jq unzip htop net-tools 2>/dev/null
            ;;
        centos|rhel|almalinux|rocky)
            if [ "${OS_VERSION%%.*}" -ge 8 ] 2>/dev/null; then
                dnf install -y curl wget git ca-certificates gnupg2 \
                    openssl jq unzip htop net-tools 2>/dev/null
            else
                yum install -y curl wget git ca-certificates gnupg2 \
                    openssl jq unzip htop net-tools 2>/dev/null
            fi
            ;;
        fedora)
            dnf install -y curl wget git ca-certificates gnupg2 \
                openssl jq unzip htop net-tools 2>/dev/null
            ;;
    esac
    
    print_success "Dependências instaladas"
}

install_docker() {
    print_step "Instalando Docker..."
    
    if command -v docker &> /dev/null; then
        local docker_version
        docker_version=$(docker --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
        print_warning "Docker já instalado: v$docker_version"
        
        systemctl start docker 2>/dev/null || true
        systemctl enable docker 2>/dev/null || true
        return 0
    fi
    
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    sh /tmp/get-docker.sh 2>/dev/null
    rm -f /tmp/get-docker.sh
    
    systemctl start docker 2>/dev/null || true
    systemctl enable docker 2>/dev/null || true
    
    # Instalar Docker Compose
    if ! command -v docker-compose &> /dev/null; then
        local compose_version
        compose_version=$(curl -s https://api.github.com/repos/docker/compose/releases/latest 2>/dev/null | grep '"tag_name"' | sed -E 's/.*"([^"]+)".*/\1/')
        compose_version=${compose_version:-v2.24.0}
        curl -L "https://github.com/docker/compose/releases/download/${compose_version}/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose 2>/dev/null
        chmod +x /usr/local/bin/docker-compose
    fi
    
    print_success "Docker instalado: $(docker --version 2>/dev/null)"
}

install_portainer() {
    print_step "Instalando Portainer..."
    
    if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -q "^portainer$"; then
        print_warning "Portainer já existe"
        docker start portainer 2>/dev/null || true
        return 0
    fi
    
    docker volume create portainer_data 2>/dev/null || true
    
    docker run -d \
        --name portainer \
        --restart=always \
        -p 8000:8000 \
        -p ${PORTAINER_PORT}:9443 \
        -v /var/run/docker.sock:/var/run/docker.sock \
        -v portainer_data:/data \
        portainer/portainer-ce:latest 2>/dev/null
    
    print_success "Portainer instalado na porta $PORTAINER_PORT"
}

install_nodejs() {
    print_step "Instalando Node.js 18..."
    
    if command -v node &> /dev/null; then
        local node_version
        node_version=$(node -v 2>/dev/null)
        print_warning "Node.js já instalado: $node_version"
        return 0
    fi
    
    case $OS in
        ubuntu|debian)
            curl -fsSL https://deb.nodesource.com/setup_18.x | bash - 2>/dev/null
            apt-get install -y nodejs 2>/dev/null
            ;;
        centos|rhel|almalinux|rocky|fedora)
            curl -fsSL https://rpm.nodesource.com/setup_18.x | bash - 2>/dev/null
            if [ "$OS" = "fedora" ] || [ "${OS_VERSION%%.*}" -ge 8 ] 2>/dev/null; then
                dnf install -y nodejs 2>/dev/null
            else
                yum install -y nodejs 2>/dev/null
            fi
            ;;
    esac
    
    npm install -g pm2 2>/dev/null || true
    
    print_success "Node.js instalado: $(node -v 2>/dev/null)"
}

install_nginx() {
    print_step "Instalando Nginx..."
    
    case $OS in
        ubuntu|debian)
            apt-get install -y nginx 2>/dev/null
            ;;
        centos|rhel|almalinux|rocky|fedora)
            if [ "$OS" = "fedora" ] || [ "${OS_VERSION%%.*}" -ge 8 ] 2>/dev/null; then
                dnf install -y nginx 2>/dev/null
            else
                yum install -y nginx 2>/dev/null
            fi
            ;;
    esac
    
    systemctl start nginx 2>/dev/null || true
    systemctl enable nginx 2>/dev/null || true
    
    print_success "Nginx instalado"
}

configure_nginx() {
    local domain=$1
    local app_dir=$2
    
    print_step "Configurando Nginx para $domain..."
    
    mkdir -p /etc/nginx/sites-available
    mkdir -p /etc/nginx/sites-enabled
    
    if ! grep -q "sites-enabled" /etc/nginx/nginx.conf 2>/dev/null; then
        cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.bak
        sed -i '/http {/a \    include /etc/nginx/sites-enabled/*.conf;' /etc/nginx/nginx.conf 2>/dev/null || true
    fi
    
    cat > /etc/nginx/sites-available/omniflow.conf << NGINXEOF
# OmniFlow Nginx Configuration - Generated by auto-install.sh v$VERSION

limit_req_zone \$binary_remote_addr zone=api:10m rate=10r/s;
limit_req_zone \$binary_remote_addr zone=general:10m rate=30r/s;
limit_conn_zone \$binary_remote_addr zone=conn_limit:10m;

server {
    listen 80;
    listen [::]:80;
    server_name $domain www.$domain;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    root $app_dir/dist;
    index index.html;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript image/svg+xml;

    limit_conn conn_limit 20;

    location ~* \.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location /api/ {
        limit_req zone=api burst=20 nodelay;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location / {
        limit_req zone=general burst=30 nodelay;
        try_files \$uri \$uri/ /index.html;
    }

    location /health {
        access_log off;
        return 200 'OK';
        add_header Content-Type text/plain;
    }

    location ~ /\. { deny all; }
    location ~ \.(env|git|md|lock|log)$ { deny all; }
}
NGINXEOF

    ln -sf /etc/nginx/sites-available/omniflow.conf /etc/nginx/sites-enabled/omniflow.conf
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    if nginx -t 2>/dev/null; then
        systemctl reload nginx 2>/dev/null || true
        print_success "Nginx configurado para $domain"
    else
        print_error "Erro na configuração do Nginx"
    fi
}

install_ssl() {
    local domain=$1
    local email=$2
    
    print_step "Instalando SSL (Let's Encrypt)..."
    
    case $OS in
        ubuntu|debian)
            apt-get install -y certbot python3-certbot-nginx 2>/dev/null
            ;;
        centos|rhel|almalinux|rocky|fedora)
            if [ "${OS_VERSION%%.*}" -ge 8 ] 2>/dev/null; then
                dnf install -y certbot python3-certbot-nginx 2>/dev/null
            else
                yum install -y certbot python3-certbot-nginx 2>/dev/null
            fi
            ;;
    esac
    
    mkdir -p /var/www/certbot
    
    if certbot --nginx -d "$domain" -d "www.$domain" \
        --non-interactive --agree-tos --email "$email" \
        --redirect --hsts --staple-ocsp 2>/dev/null; then
        
        print_success "SSL instalado com sucesso!"
        HAS_SSL="true"
        
        if ! crontab -l 2>/dev/null | grep -q "certbot renew"; then
            (crontab -l 2>/dev/null; echo "0 3 * * * /usr/bin/certbot renew --quiet --post-hook 'systemctl reload nginx'") | crontab -
        fi
    else
        print_warning "Não foi possível obter certificado SSL"
        print_info "Configure manualmente: certbot --nginx -d $domain"
    fi
}

configure_firewall() {
    print_step "Configurando firewall..."
    
    if command -v ufw &> /dev/null; then
        ufw allow 22/tcp 2>/dev/null || true
        ufw allow 80/tcp 2>/dev/null || true
        ufw allow 443/tcp 2>/dev/null || true
        if [ "$INSTALL_PORTAINER" = "s" ] || [ "$INSTALL_PORTAINER" = "S" ]; then
            ufw allow ${PORTAINER_PORT}/tcp 2>/dev/null || true
        fi
        ufw --force enable 2>/dev/null || true
        print_success "UFW configurado"
    elif command -v firewall-cmd &> /dev/null; then
        firewall-cmd --permanent --add-service=ssh 2>/dev/null || true
        firewall-cmd --permanent --add-service=http 2>/dev/null || true
        firewall-cmd --permanent --add-service=https 2>/dev/null || true
        if [ "$INSTALL_PORTAINER" = "s" ] || [ "$INSTALL_PORTAINER" = "S" ]; then
            firewall-cmd --permanent --add-port=${PORTAINER_PORT}/tcp 2>/dev/null || true
        fi
        firewall-cmd --reload 2>/dev/null || true
        print_success "Firewalld configurado"
    else
        print_warning "Nenhum firewall detectado"
    fi
}

setup_project() {
    print_step "Configurando projeto..."
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || exit 1
    
    if [ -d ".git" ]; then
        print_info "Atualizando repositório existente..."
        git fetch --all 2>/dev/null || true
        git reset --hard origin/main 2>/dev/null || git reset --hard origin/master 2>/dev/null || true
    else
        print_info "Clonando repositório..."
        if [ -n "$REPO_URL" ]; then
            git clone "$REPO_URL" . 2>/dev/null || {
                print_error "Falha ao clonar repositório"
                return 1
            }
        else
            print_error "URL do repositório não informada"
            return 1
        fi
    fi
    
    cat > .env << ENVEOF
# OmniFlow - Generated by auto-install.sh v$VERSION
# Copyright © $COPYRIGHT - Todos os direitos reservados
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
NODE_ENV=production
ENVEOF
    
    chmod 600 .env
    
    print_info "Instalando dependências do projeto..."
    npm ci --production=false 2>/dev/null || npm install 2>/dev/null
    
    print_info "Compilando projeto..."
    npm run build 2>/dev/null || {
        print_error "Falha ao compilar projeto"
        return 1
    }
    
    print_success "Projeto configurado"
}

create_maintenance_scripts() {
    print_step "Criando scripts de manutenção..."
    
    mkdir -p "$BACKUP_DIR"
    
    # Script de backup
    cat > /usr/local/bin/omniflow-backup << 'BACKUPSCRIPT'
#!/bin/bash
BACKUP_DIR="/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"
echo "[$DATE] Iniciando backup do OmniFlow..."
if [ -d "/opt/omniflow" ]; then
    tar czf "$BACKUP_DIR/omniflow_$DATE.tar.gz" --exclude='node_modules' --exclude='dist' --exclude='.git' /opt/omniflow 2>/dev/null
    echo "✓ Backup criado: $BACKUP_DIR/omniflow_$DATE.tar.gz"
fi
find "$BACKUP_DIR" -name "*.tar.gz" -mtime +30 -delete 2>/dev/null
echo "[$DATE] Backup concluído!"
BACKUPSCRIPT
    chmod +x /usr/local/bin/omniflow-backup

    # Script de update
    cat > /usr/local/bin/omniflow-update << 'UPDATESCRIPT'
#!/bin/bash
echo "Atualizando OmniFlow..."
/usr/local/bin/omniflow-backup
cd /opt/omniflow || exit 1
git fetch --all
git reset --hard origin/main 2>/dev/null || git reset --hard origin/master
npm ci --production=false 2>/dev/null || npm install
npm run build
pm2 restart omniflow 2>/dev/null || true
systemctl reload nginx 2>/dev/null || true
echo "✓ Atualização concluída!"
UPDATESCRIPT
    chmod +x /usr/local/bin/omniflow-update

    # Script de health check
    cat > /usr/local/bin/omniflow-health << 'HEALTHSCRIPT'
#!/bin/bash
echo ""
echo "========== OmniFlow Health Check =========="
echo ""
echo -n "Nginx:     "; systemctl is-active nginx 2>/dev/null || echo "não instalado"
echo -n "Docker:    "; systemctl is-active docker 2>/dev/null || echo "não instalado"
echo -n "Portainer: "; docker ps --format '{{.Names}}' 2>/dev/null | grep -q portainer && echo "active" || echo "não instalado"
echo -n "HTTP:      "; curl -s -o /dev/null -w "%{http_code}" http://localhost/ 2>/dev/null || echo "erro"
echo -n "Disco:     "; df -h / | awk 'NR==2 {print $5 " usado"}'
echo -n "Memória:   "; free | grep Mem | awk '{printf "%.0f%% usado\n", $3/$2 * 100}'
echo ""
echo "============================================"
HEALTHSCRIPT
    chmod +x /usr/local/bin/omniflow-health
    
    # Cron para backup diário
    if ! crontab -l 2>/dev/null | grep -q "omniflow-backup"; then
        (crontab -l 2>/dev/null; echo "0 3 * * * /usr/local/bin/omniflow-backup >> /var/log/omniflow-backup.log 2>&1") | crontab -
    fi
    
    print_success "Scripts criados: omniflow-backup, omniflow-update, omniflow-health"
}

show_summary() {
    local domain=$1
    local with_portainer=$2
    
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || curl -s -4 icanhazip.com 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo ""
    echo -e "${GREEN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}        ${WHITE}✓ INSTALAÇÃO DO OMNIFLOW CONCLUÍDA COM SUCESSO!${NC}                     ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}  ${CYAN}URLs de Acesso:${NC}                                                          ${GREEN}║${NC}"
    if [ "$HAS_SSL" = "true" ]; then
        echo -e "${GREEN}    ║${NC}    • Aplicação:  ${WHITE}https://$domain${NC}                                        ${GREEN}║${NC}"
    else
        echo -e "${GREEN}    ║${NC}    • Aplicação:  ${WHITE}http://$domain${NC}                                         ${GREEN}║${NC}"
    fi
    
    if [ "$with_portainer" = "s" ] || [ "$with_portainer" = "S" ]; then
        echo -e "${GREEN}    ║${NC}    • Portainer:  ${WHITE}https://$server_ip:$PORTAINER_PORT${NC}                              ${GREEN}║${NC}"
    fi
    
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}  ${CYAN}Diretórios:${NC}                                                              ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}    • Aplicação: ${DIM}$APP_DIR${NC}                                             ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}    • Backups:   ${DIM}$BACKUP_DIR${NC}                                      ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}  ${MAGENTA}Comandos Úteis:${NC}                                                          ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}    • ${WHITE}omniflow-health${NC}  - Verificar status do sistema                       ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}    • ${WHITE}omniflow-backup${NC}  - Fazer backup manual                               ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}    • ${WHITE}omniflow-update${NC}  - Atualizar para última versão                      ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    # Mostrar mensagem de doação
    show_donation_message
}

# ============================================================================
# MODOS DE INSTALAÇÃO
# ============================================================================

install_vps() {
    echo ""
    print_info "Iniciando instalação completa em VPS..."
    echo ""
    
    run_system_checks
    
    echo -e "${CYAN}    ═══════════════════════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}      Configuração do OmniFlow${NC}"
    echo -e "${CYAN}    ═══════════════════════════════════════════════════════════════════════════${NC}"
    echo ""
    
    echo -n "    URL do repositório Git: "
    read -r REPO_URL < /dev/tty 2>/dev/null || read -r REPO_URL
    
    echo -n "    Seu domínio (ex: omniflow.com.br): "
    read -r DOMAIN < /dev/tty 2>/dev/null || read -r DOMAIN
    
    echo -n "    Seu email (para SSL): "
    read -r EMAIL < /dev/tty 2>/dev/null || read -r EMAIL
    
    echo -n "    URL do Supabase: "
    read -r SUPABASE_URL < /dev/tty 2>/dev/null || read -r SUPABASE_URL
    
    echo -n "    Chave pública do Supabase: "
    read -r SUPABASE_KEY < /dev/tty 2>/dev/null || read -r SUPABASE_KEY
    
    echo -n "    ID do projeto Supabase: "
    read -r SUPABASE_PROJECT_ID < /dev/tty 2>/dev/null || read -r SUPABASE_PROJECT_ID
    
    echo -n "    Instalar SSL automático? (S/n): "
    read -r INSTALL_SSL < /dev/tty 2>/dev/null || read -r INSTALL_SSL
    INSTALL_SSL=${INSTALL_SSL:-S}
    
    echo -n "    Instalar Portainer? (S/n): "
    read -r INSTALL_PORTAINER < /dev/tty 2>/dev/null || read -r INSTALL_PORTAINER
    INSTALL_PORTAINER=${INSTALL_PORTAINER:-S}
    
    echo ""
    print_step "Iniciando instalação..."
    echo ""
    
    install_dependencies
    install_docker
    install_nodejs
    install_nginx
    
    if [ "$INSTALL_PORTAINER" = "s" ] || [ "$INSTALL_PORTAINER" = "S" ]; then
        install_portainer
    fi
    
    setup_project
    configure_nginx "$DOMAIN" "$APP_DIR"
    
    if [ "$INSTALL_SSL" = "s" ] || [ "$INSTALL_SSL" = "S" ]; then
        install_ssl "$DOMAIN" "$EMAIL"
    fi
    
    configure_firewall
    create_maintenance_scripts
    show_summary "$DOMAIN" "$INSTALL_PORTAINER"
}

install_portainer_only() {
    echo ""
    print_info "Instalando apenas Portainer..."
    echo ""
    
    run_system_checks
    install_dependencies
    install_docker
    install_portainer
    configure_firewall
    
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo ""
    echo -e "${GREEN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}              ${WHITE}✓ PORTAINER INSTALADO COM SUCESSO!${NC}                            ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}      ${CYAN}Acesse:${NC} ${WHITE}https://$server_ip:$PORTAINER_PORT${NC}                                   ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}      ${YELLOW}Crie uma senha de administrador no primeiro acesso.${NC}                  ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    # Mostrar mensagem de doação
    show_donation_message
}

install_docker_compose() {
    echo ""
    print_info "Instalação via Docker Compose..."
    echo ""
    
    run_system_checks
    
    echo -n "    URL do repositório Git: "
    read -r REPO_URL < /dev/tty 2>/dev/null || read -r REPO_URL
    
    echo -n "    URL do Supabase: "
    read -r SUPABASE_URL < /dev/tty 2>/dev/null || read -r SUPABASE_URL
    
    echo -n "    Chave pública do Supabase: "
    read -r SUPABASE_KEY < /dev/tty 2>/dev/null || read -r SUPABASE_KEY
    
    echo -n "    ID do projeto Supabase: "
    read -r SUPABASE_PROJECT_ID < /dev/tty 2>/dev/null || read -r SUPABASE_PROJECT_ID
    
    echo ""
    
    install_dependencies
    install_docker
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || exit 1
    
    if [ -d ".git" ]; then
        git pull 2>/dev/null
    else
        git clone "$REPO_URL" . 2>/dev/null
    fi
    
    cat > .env << ENVEOF
# OmniFlow - Generated by auto-install.sh v$VERSION
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
NODE_ENV=production
ENVEOF
    
    docker-compose up -d --build 2>/dev/null
    
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo ""
    echo -e "${GREEN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}          ${WHITE}✓ OMNIFLOW INSTALADO VIA DOCKER COMPOSE!${NC}                         ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}      ${CYAN}Acesse:${NC} ${WHITE}http://$server_ip${NC}                                             ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    # Mostrar mensagem de doação
    show_donation_message
}

install_cpanel() {
    echo ""
    echo -e "${CYAN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}    ║${NC}                     ${WHITE}Instalação em cPanel${NC}                                    ${CYAN}║${NC}"
    echo -e "${CYAN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "${WHITE}    Passos para instalar o OmniFlow em cPanel:${NC}"
    echo ""
    echo "    1. Clone o repositório localmente:"
    echo "       git clone <url> omniflow && cd omniflow"
    echo ""
    echo "    2. Configure o .env com suas credenciais Supabase"
    echo ""
    echo "    3. Build: npm install && npm run build"
    echo ""
    echo "    4. No cPanel > File Manager, faça upload da pasta 'dist' para public_html"
    echo ""
    echo "    5. Crie .htaccess em public_html:"
    echo ""
    echo "       RewriteEngine On"
    echo "       RewriteBase /"
    echo "       RewriteRule ^index\\.html\$ - [L]"
    echo "       RewriteCond %{REQUEST_FILENAME} !-f"
    echo "       RewriteCond %{REQUEST_FILENAME} !-d"
    echo "       RewriteRule . /index.html [L]"
    echo ""
    echo "    6. Configure SSL no cPanel (Let's Encrypt gratuito)"
    echo ""
    echo -e "${GREEN}    ✓ Pronto!${NC}"
    echo ""
    echo -n "    Pressione ENTER para voltar ao menu..."
    read -r dummy < /dev/tty 2>/dev/null || read -r dummy
}

install_localhost() {
    echo ""
    print_info "Instalação para desenvolvimento local..."
    echo ""
    
    if ! command -v node &> /dev/null; then
        print_error "Node.js não encontrado. Instale Node.js 18+ primeiro."
        echo "    Download: https://nodejs.org/"
        echo ""
        echo -n "    Pressione ENTER para voltar ao menu..."
        read -r dummy < /dev/tty 2>/dev/null || read -r dummy
        return
    fi
    
    print_success "Node.js encontrado: $(node -v)"
    
    echo -n "    Caminho de instalação (./omniflow): "
    read -r INSTALL_PATH < /dev/tty 2>/dev/null || read -r INSTALL_PATH
    INSTALL_PATH=${INSTALL_PATH:-./omniflow}
    
    echo -n "    URL do repositório Git: "
    read -r REPO_URL < /dev/tty 2>/dev/null || read -r REPO_URL
    
    echo -n "    URL do Supabase: "
    read -r SUPABASE_URL < /dev/tty 2>/dev/null || read -r SUPABASE_URL
    
    echo -n "    Chave pública do Supabase: "
    read -r SUPABASE_KEY < /dev/tty 2>/dev/null || read -r SUPABASE_KEY
    
    echo -n "    ID do projeto Supabase: "
    read -r SUPABASE_PROJECT_ID < /dev/tty 2>/dev/null || read -r SUPABASE_PROJECT_ID
    
    mkdir -p "$INSTALL_PATH"
    cd "$INSTALL_PATH" || exit 1
    
    if [ -d ".git" ]; then
        git pull 2>/dev/null
    else
        git clone "$REPO_URL" . 2>/dev/null
    fi
    
    cat > .env << ENVEOF
# OmniFlow - Generated by auto-install.sh v$VERSION
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
ENVEOF
    
    print_info "Instalando dependências..."
    npm install 2>/dev/null
    
    echo ""
    echo -e "${GREEN}    ╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}        ${WHITE}✓ INSTALAÇÃO PARA DESENVOLVIMENTO CONCLUÍDA!${NC}                       ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}      Para iniciar: ${WHITE}cd $INSTALL_PATH && npm run dev${NC}                         ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}      Acesso: ${WHITE}http://localhost:5173${NC}                                         ${GREEN}║${NC}"
    echo -e "${GREEN}    ║${NC}                                                                           ${GREEN}║${NC}"
    echo -e "${GREEN}    ╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    # Mostrar mensagem de doação
    show_donation_message
}

install_virtualbox() {
    echo ""
    print_info "Instalação em VirtualBox (igual VPS)..."
    echo ""
    install_vps
}

# ============================================================================
# MENU PRINCIPAL PROFISSIONAL
# ============================================================================

show_menu() {
    echo ""
    echo -e "${CYAN}    ┌───────────────────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${CYAN}    │${NC}                    ${WHITE}SELECIONE O MODO DE INSTALAÇÃO${NC}                          ${CYAN}│${NC}"
    echo -e "${CYAN}    ├───────────────────────────────────────────────────────────────────────────┤${NC}"
    echo -e "${CYAN}    │${NC}                                                                           ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}1)${NC} 🖥️  VPS/Servidor      ${WHITE}Docker, Nginx, SSL e Portainer${NC} ${YELLOW}[RECOMENDADO]${NC}  ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}2)${NC} 🐳 Portainer Only     ${WHITE}Apenas Portainer (gerenciamento Docker)${NC}     ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}3)${NC} 📦 Docker Compose     ${WHITE}Via Docker Compose (sem Portainer)${NC}          ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}4)${NC} 🌐 cPanel             ${WHITE}Instruções para hospedagem cPanel${NC}           ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}5)${NC} 💻 Localhost          ${WHITE}Desenvolvimento local${NC}                       ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${GREEN}6)${NC} 📀 VirtualBox         ${WHITE}Instalação em VM de teste${NC}                   ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}    ${RED}7)${NC} 🚪 Sair                                                              ${CYAN}│${NC}"
    echo -e "${CYAN}    │${NC}                                                                           ${CYAN}│${NC}"
    echo -e "${CYAN}    └───────────────────────────────────────────────────────────────────────────┘${NC}"
    echo ""
}

# Executar modo CLI (não-interativo)
run_cli_mode() {
    case "$CLI_MODE" in
        vps)
            DOMAIN="$CLI_DOMAIN"
            EMAIL="$CLI_EMAIL"
            REPO_URL="$CLI_REPO"
            INSTALL_SSL="$CLI_SSL"
            INSTALL_PORTAINER="$CLI_PORTAINER"
            install_vps
            ;;
        portainer)
            install_portainer_only
            ;;
        docker)
            REPO_URL="$CLI_REPO"
            install_docker_compose
            ;;
        cpanel)
            install_cpanel
            ;;
        localhost)
            REPO_URL="$CLI_REPO"
            install_localhost
            ;;
        virtualbox)
            DOMAIN="$CLI_DOMAIN"
            EMAIL="$CLI_EMAIL"
            REPO_URL="$CLI_REPO"
            INSTALL_SSL="$CLI_SSL"
            install_virtualbox
            ;;
        *)
            print_error "Modo inválido: $CLI_MODE"
            print_info "Modos válidos: vps, portainer, docker, cpanel, localhost, virtualbox"
            exit 1
            ;;
    esac
}

# ============================================================================
# FUNÇÃO PRINCIPAL
# ============================================================================

main() {
    # Parsear argumentos CLI
    parse_args "$@"
    
    mkdir -p "$(dirname "$LOG_FILE")" 2>/dev/null || true
    echo "[v$VERSION] Installation started at $(date)" > "$LOG_FILE" 2>/dev/null || true
    
    # Se stdin não é um terminal (pipe), redirecionar para /dev/tty
    if [ ! -t 0 ]; then
        if [ -e /dev/tty ]; then
            exec 0</dev/tty
            print_info "Modo pipe detectado - redirecionando para terminal interativo"
        else
            if [ -z "$CLI_MODE" ]; then
                print_error "Terminal não disponível e modo não especificado"
                print_info "Use: --mode [vps|portainer|docker|cpanel|localhost|virtualbox]"
                exit 1
            fi
        fi
    fi
    
    show_banner
    show_license_warning
    check_root
    
    # Se modo CLI especificado, executar diretamente
    if [ -n "$CLI_MODE" ]; then
        print_info "Executando em modo CLI: $CLI_MODE"
        run_cli_mode
        exit 0
    fi
    
    local choice
    
    while true; do
        show_menu
        echo -n "      Digite sua escolha [1-7]: "
        
        read -r choice
        
        choice=$(echo "$choice" | tr -d '[:space:]')
        
        case "$choice" in
            1)
                install_vps
                break
                ;;
            2)
                install_portainer_only
                break
                ;;
            3)
                install_docker_compose
                break
                ;;
            4)
                install_cpanel
                show_banner
                show_license_warning
                ;;
            5)
                install_localhost
                break
                ;;
            6)
                install_virtualbox
                break
                ;;
            7|q|Q|exit|sair)
                show_exit_message
                exit 0
                ;;
            "")
                show_banner
                show_license_warning
                ;;
            *)
                echo ""
                print_error "Opção inválida: '$choice'"
                print_info "Digite um número de 1 a 7"
                echo ""
                sleep 1
                show_banner
                show_license_warning
                ;;
        esac
    done
}

# Executar passando todos os argumentos
main "$@"
