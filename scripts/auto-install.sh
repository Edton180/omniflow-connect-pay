#!/bin/bash
# ============================================================================
# OmniFlow Connect Pay - Instalador Automático v8.3.1
# Copyright 2024-2026 - Todos os direitos reservados
# Baseado no modelo Whazing-SaaS para máxima confiabilidade
# ============================================================================

# IMPORTANTE: NÃO usar set -e - tratamento de erro manual
VERSION="8.3.2"
APP_NAME="OmniFlow Connect Pay"
APP_DIR="/opt/omniflow"
REPO_URL="https://github.com/Edton180/omniflow-connect-pay.git"
INSTALL_LOG="/var/log/omniflow-install.log"
NODE_VERSION="20"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

# Reset cores do terminal (estilo Whazing)
tput init 2>/dev/null || true

# Variáveis globais
OS=""
OS_VERSION=""
CLI_MODE=false
INSTALL_TYPE=""
DOMAIN=""
EMAIL=""
SSL_ENABLED=false

# ============================================================================
# FUNÇÕES DE LOG E OUTPUT
# ============================================================================

init_log() {
    mkdir -p "$(dirname "$INSTALL_LOG")" 2>/dev/null || true
    echo "=== OmniFlow Install Log - $(date) - v$VERSION ===" > "$INSTALL_LOG" 2>/dev/null || true
}

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$INSTALL_LOG" 2>/dev/null || true; }
print_success() { echo -e "    ${GREEN}✓${NC} $1"; log "SUCCESS: $1"; }
print_error() { echo -e "    ${RED}✗${NC} $1"; log "ERROR: $1"; }
print_warning() { echo -e "    ${YELLOW}!${NC} $1"; log "WARNING: $1"; }
print_info() { echo -e "    ${BLUE}ℹ${NC} $1"; log "INFO: $1"; }
print_step() { echo ""; echo -e "    ${CYAN}▶${NC} ${WHITE}$1${NC}"; log "STEP: $1"; }

# ============================================================================
# FUNÇÕES DE LEITURA (ULTRA ROBUSTAS - ESTILO WHAZING)
# ============================================================================

# Função de leitura robusta com timeout
robust_read() {
    local prompt="$1"
    local default="$2"
    local result=""
    local timeout_seconds="${3:-120}"
    
    if [ -n "$default" ]; then
        printf "    %s [%s]: " "$prompt" "$default"
    else
        printf "    %s: " "$prompt"
    fi
    
    # Tentar ler com timeout
    if [ -e /dev/tty ]; then
        if command -v timeout &>/dev/null; then
            result=$(timeout "$timeout_seconds" bash -c 'IFS= read -r line < /dev/tty; echo "$line"' 2>/dev/null) || result=""
        else
            IFS= read -r result < /dev/tty 2>/dev/null || result=""
        fi
    else
        IFS= read -r -t "$timeout_seconds" result 2>/dev/null || result=""
    fi
    
    # Retornar resultado ou default
    result=$(echo "$result" | tr -d '\r\n')
    if [ -z "$result" ]; then
        printf '%s' "$default"
    else
        printf '%s' "$result"
    fi
}

# Função específica para menu - SIMPLES e DIRETA
read_menu_option() {
    local choice=""
    
    printf "    Escolha uma opção [0-7]: "
    
    # Sempre usar /dev/tty para leitura interativa
    if [ -e /dev/tty ]; then
        IFS= read -r choice < /dev/tty 2>/dev/null || choice=""
    else
        IFS= read -r choice 2>/dev/null || choice=""
    fi
    
    # Limpar espaços e retornar
    choice=$(echo "$choice" | tr -d '[:space:]\r\n')
    printf '%s' "$choice"
}

press_enter_to_continue() {
    echo ""
    echo -n "    Pressione ENTER para continuar..."
    if [ -t 0 ]; then
        read -r 2>/dev/null || true
    elif [ -e /dev/tty ]; then
        read -r </dev/tty 2>/dev/null || true
    else
        sleep 2
    fi
}

# ============================================================================
# AVISOS LEGAIS E DOAÇÃO
# ============================================================================

show_license_warning() {
    clear
    echo ""
    echo -e "    ${RED}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}          ${YELLOW}⚠️  AVISO LEGAL - LEIA COM ATENÇÃO ⚠️${NC}               ${RED}║${NC}"
    echo -e "    ${RED}╠══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${RED}║${NC}  Este software é ${WHITE}PROPRIETÁRIO${NC} e protegido por ${WHITE}direitos autorais${NC}  ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  conforme a ${CYAN}Lei 9.609/98${NC} (Lei de Software do Brasil).          ${RED}║${NC}"
    echo -e "    ${RED}║${NC}                                                                  ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${YELLOW}É EXPRESSAMENTE PROIBIDO:${NC}                                      ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Copiar, modificar ou distribuir sem autorização              ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Remover avisos de copyright ou créditos                      ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Usar para fins comerciais sem licença válida                 ${RED}║${NC}"
    echo -e "    ${RED}║${NC}                                                                  ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${WHITE}Violações: multas até 3.000 salários + detenção 6m-2a${NC}          ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  © 2024-2026 OmniFlow Connect Pay - Todos os direitos reservados ${RED}║${NC}"
    echo -e "    ${RED}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    sleep 2
}

show_donation() {
    echo ""
    echo -e "    ${GREEN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}              ${YELLOW}💝 APOIE O PROJETO OMNIFLOW 💝${NC}                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}  Se este projeto foi útil, considere fazer uma doação!          ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}Chave PIX (CPF):${NC} ${WHITE}046.469.472-85${NC}                              ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${PURPLE}Qualquer valor ajuda a manter o projeto ativo!${NC}               ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_banner() {
    clear
    echo ""
    echo -e "    ${CYAN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE}  ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE}  ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝ ${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}                                                                  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}              ${GREEN}★★★ CONNECT PAY - v$VERSION ★★★${NC}                   ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}       ${WHITE}WhatsApp • Telegram • Instagram • Email • WebChat${NC}        ${CYAN}║${NC}"
    echo -e "    ${CYAN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_no_support_warning() {
    echo ""
    echo -e "    ${YELLOW}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${YELLOW}║${NC}              ${RED}⚠️  AVISO IMPORTANTE ⚠️${NC}                            ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}╠══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${YELLOW}║${NC}  ${WHITE}NÃO OFERECEMOS SUPORTE para:${NC}                                  ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • Instalação do sistema                                        ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • Correção de bugs ou problemas                                ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • Configuração de servidores                                   ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}                                                                  ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  ${CYAN}O sistema está completo e funcional.${NC}                          ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  ${CYAN}Quem instalar ou modificar deve ter conhecimentos de:${NC}         ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • Linux (Ubuntu/Debian)                                        ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • Node.js/TypeScript                                           ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • Docker e Nginx                                               ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}║${NC}  • PostgreSQL/Supabase                                          ${YELLOW}║${NC}"
    echo -e "    ${YELLOW}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# ============================================================================
# VERIFICAÇÕES DO SISTEMA
# ============================================================================

check_reboot_required() {
    if [ -f /var/run/reboot-required ]; then
        echo ""
        print_error "O sistema precisa ser reiniciado antes de continuar!"
        print_info "Execute: sudo reboot"
        print_info "Após reiniciar, execute o instalador novamente."
        echo ""
        exit 1
    fi
    print_success "Nenhuma reinicialização pendente"
}

check_root() {
    if [ "$(id -u)" -ne 0 ]; then
        echo ""
        print_error "Este script precisa ser executado como root!"
        print_info "Execute: sudo bash $0"
        echo ""
        exit 1
    fi
    print_success "Executando como root"
}

detect_os() {
    print_step "Detectando sistema operacional"
    
    if [ -f /etc/os-release ]; then
        . /etc/os-release
        OS="$ID"
        OS_VERSION="$VERSION_ID"
    elif [ -f /etc/redhat-release ]; then
        OS="centos"
        OS_VERSION=$(cat /etc/redhat-release | grep -oE '[0-9]+' | head -1)
    elif [ "$(uname)" = "Darwin" ]; then
        OS="macos"
        OS_VERSION=$(sw_vers -productVersion 2>/dev/null || echo "unknown")
    else
        OS="unknown"
        OS_VERSION="unknown"
    fi
    
    case "$OS" in
        ubuntu)
            if [ "$OS_VERSION" = "20.04" ] || [ "$OS_VERSION" = "22.04" ] || [ "$OS_VERSION" = "24.04" ]; then
                print_success "Ubuntu $OS_VERSION - Totalmente compatível"
            else
                print_warning "Ubuntu $OS_VERSION - Pode ter problemas. Recomendado: 20.04, 22.04 ou 24.04"
            fi
            ;;
        debian)
            print_success "Debian $OS_VERSION detectado"
            ;;
        centos|rhel|rocky|almalinux)
            print_success "$OS $OS_VERSION detectado"
            ;;
        macos)
            print_warning "macOS detectado - Modo desenvolvimento apenas"
            ;;
        *)
            print_warning "Sistema $OS não testado oficialmente"
            ;;
    esac
    
    log "OS: $OS $OS_VERSION"
}

check_prerequisites() {
    print_step "Verificando pré-requisitos do sistema"
    
    local errors=0
    
    # RAM - com fallback se free não funcionar
    local total_ram=0
    if command -v free &>/dev/null; then
        total_ram=$(free -m 2>/dev/null | awk '/^Mem:/{print $2}') || total_ram=0
    fi
    
    if [ -z "$total_ram" ] || [ "$total_ram" = "0" ]; then
        print_warning "Não foi possível verificar RAM"
        total_ram=2048  # Assumir OK
    elif [ "$total_ram" -lt 1024 ]; then
        print_warning "RAM: ${total_ram}MB (Recomendado: 2GB+)"
    else
        print_success "RAM: ${total_ram}MB"
    fi
    
    # Disco - com fallback
    local free_disk=0
    if command -v df &>/dev/null; then
        free_disk=$(df -BG / 2>/dev/null | awk 'NR==2{gsub("G",""); print $4}') || free_disk=0
    fi
    
    if [ -z "$free_disk" ] || [ "$free_disk" = "0" ]; then
        print_warning "Não foi possível verificar espaço em disco"
        free_disk=20  # Assumir OK
    elif [ "$free_disk" -lt 5 ]; then
        print_error "Espaço em disco insuficiente: ${free_disk}GB (Mínimo: 5GB)"
        errors=$((errors + 1))
    else
        print_success "Espaço em disco: ${free_disk}GB"
    fi
    
    # Internet
    if ping -c 1 -W 5 google.com &>/dev/null || ping -c 1 -W 5 8.8.8.8 &>/dev/null; then
        print_success "Conectividade com internet"
    else
        print_error "Sem conexão com a internet"
        errors=$((errors + 1))
    fi
    
    # Portas
    for port in 80 443 3000; do
        if netstat -tuln 2>/dev/null | grep -q ":$port " || ss -tuln 2>/dev/null | grep -q ":$port "; then
            print_warning "Porta $port em uso"
        else
            print_success "Porta $port disponível"
        fi
    done
    
    if [ $errors -gt 0 ]; then
        print_error "Há $errors erro(s) crítico(s). Corrija antes de continuar."
        return 1
    fi
    
    return 0
}

check_dns_propagation() {
    local domain="$1"
    
    if [ -z "$domain" ] || [ "$domain" = "localhost" ]; then
        return 0
    fi
    
    print_step "Verificando propagação DNS para $domain"
    
    # Obter IP do servidor
    local server_ip=$(get_server_ip)
    
    # Verificar DNS
    local dns_ip=""
    dns_ip=$(dig +short "$domain" 2>/dev/null | head -1) || \
    dns_ip=$(nslookup "$domain" 2>/dev/null | grep -A1 "Name:" | grep "Address:" | awk '{print $2}' | head -1) || \
    dns_ip=$(host "$domain" 2>/dev/null | grep "has address" | awk '{print $4}' | head -1)
    
    if [ -z "$dns_ip" ]; then
        print_warning "DNS não propagado ainda para $domain"
        print_info "Aponte o DNS do domínio para: $server_ip"
        print_info "Aguarde até 24-48 horas para propagação completa"
        return 1
    fi
    
    if [ "$dns_ip" = "$server_ip" ]; then
        print_success "DNS propagado corretamente: $domain -> $server_ip"
        return 0
    else
        print_warning "DNS aponta para $dns_ip, mas o servidor é $server_ip"
        print_info "Atualize o registro A do DNS para: $server_ip"
        return 1
    fi
}

# ============================================================================
# INSTALAÇÃO DE DEPENDÊNCIAS
# ============================================================================

install_base_dependencies() {
    print_step "Instalando dependências base do sistema"
    
    export DEBIAN_FRONTEND=noninteractive
    
    case "$OS" in
        ubuntu|debian)
            print_info "Atualizando lista de pacotes..."
            apt-get update -y >> "$INSTALL_LOG" 2>&1 || print_warning "Falha ao atualizar lista"
            
            local packages=(
                "curl" "wget" "gnupg2" "ca-certificates" "lsb-release"
                "apt-transport-https" "software-properties-common"
                "unzip" "net-tools" "git" "build-essential"
                "python3" "python3-pip" "libvips-dev" "libpng-dev" "libjpeg-dev"
                "dnsutils" "bind9-host"
            )
            
            for pkg in "${packages[@]}"; do
                if dpkg -l "$pkg" &>/dev/null 2>&1; then
                    print_success "$pkg já instalado"
                else
                    print_info "Instalando $pkg..."
                    if apt-get install -y "$pkg" >> "$INSTALL_LOG" 2>&1; then
                        print_success "$pkg instalado"
                    else
                        print_warning "Falha ao instalar $pkg"
                    fi
                fi
            done
            ;;
            
        centos|rhel|rocky|almalinux)
            print_info "Atualizando pacotes..."
            yum update -y >> "$INSTALL_LOG" 2>&1 || dnf update -y >> "$INSTALL_LOG" 2>&1 || true
            yum groupinstall -y "Development Tools" >> "$INSTALL_LOG" 2>&1 || true
            yum install -y curl wget git unzip net-tools vips-devel libpng-devel libjpeg-devel bind-utils \
                >> "$INSTALL_LOG" 2>&1 || print_warning "Algumas dependências podem ter falhado"
            print_success "Dependências base instaladas"
            ;;
            
        macos)
            if ! command -v brew &>/dev/null; then
                print_info "Instalando Homebrew..."
                /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" || true
            fi
            brew install git node vips >> "$INSTALL_LOG" 2>&1 || print_warning "Algumas dependências podem ter falhado"
            print_success "Dependências base instaladas"
            ;;
    esac
}

ensure_git() {
    if ! command -v git &>/dev/null; then
        print_step "Instalando Git"
        case "$OS" in
            ubuntu|debian)
                apt-get install -y git >> "$INSTALL_LOG" 2>&1
                ;;
            centos|rhel|rocky|almalinux)
                yum install -y git >> "$INSTALL_LOG" 2>&1 || dnf install -y git >> "$INSTALL_LOG" 2>&1
                ;;
        esac
    fi
    print_success "Git: $(git --version 2>/dev/null | head -1)"
}

ensure_nodejs() {
    print_step "Instalando Node.js v${NODE_VERSION} LTS"
    
    if command -v node &>/dev/null; then
        local current_version=$(node -v 2>/dev/null | grep -oE '[0-9]+' | head -1)
        if [ "$current_version" = "$NODE_VERSION" ]; then
            print_success "Node.js v${NODE_VERSION} já instalado"
            if ! command -v pm2 &>/dev/null; then
                npm install -g pm2 >> "$INSTALL_LOG" 2>&1 || print_warning "Falha ao instalar PM2"
            fi
            return 0
        fi
    fi
    
    case "$OS" in
        ubuntu|debian)
            print_info "Adicionando repositório NodeSource..."
            if curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$INSTALL_LOG" 2>&1; then
                print_success "Repositório NodeSource adicionado"
            else
                print_warning "Falha ao adicionar repositório"
            fi
            
            print_info "Instalando Node.js..."
            if apt-get install -y nodejs >> "$INSTALL_LOG" 2>&1; then
                print_success "Node.js instalado"
            else
                print_error "Falha ao instalar Node.js"
                return 1
            fi
            ;;
            
        centos|rhel|rocky|almalinux)
            curl -fsSL https://rpm.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$INSTALL_LOG" 2>&1 || true
            yum install -y nodejs >> "$INSTALL_LOG" 2>&1 || dnf install -y nodejs >> "$INSTALL_LOG" 2>&1
            ;;
            
        macos)
            brew install node@${NODE_VERSION} >> "$INSTALL_LOG" 2>&1 || true
            ;;
    esac
    
    print_info "Instalando PM2..."
    if npm install -g pm2 >> "$INSTALL_LOG" 2>&1; then
        print_success "PM2 instalado"
    else
        print_warning "Falha ao instalar PM2"
    fi
    
    print_success "Node.js: $(node -v 2>/dev/null || echo 'erro')"
    print_success "NPM: $(npm -v 2>/dev/null || echo 'erro')"
    print_success "PM2: $(pm2 -v 2>/dev/null || echo 'erro')"
}

ensure_docker() {
    print_step "Instalando Docker"
    
    if command -v docker &>/dev/null; then
        print_success "Docker já instalado: $(docker --version)"
        return 0
    fi
    
    case "$OS" in
        ubuntu|debian)
            print_info "Removendo versões antigas..."
            apt-get remove -y docker docker-engine docker.io containerd runc >> "$INSTALL_LOG" 2>&1 || true
            
            print_info "Instalando Docker..."
            curl -fsSL https://get.docker.com | sh >> "$INSTALL_LOG" 2>&1
            
            systemctl start docker >> "$INSTALL_LOG" 2>&1 || true
            systemctl enable docker >> "$INSTALL_LOG" 2>&1 || true
            ;;
            
        centos|rhel|rocky|almalinux)
            yum install -y yum-utils >> "$INSTALL_LOG" 2>&1 || true
            yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo >> "$INSTALL_LOG" 2>&1 || true
            yum install -y docker-ce docker-ce-cli containerd.io >> "$INSTALL_LOG" 2>&1 || true
            systemctl start docker >> "$INSTALL_LOG" 2>&1 || true
            systemctl enable docker >> "$INSTALL_LOG" 2>&1 || true
            ;;
    esac
    
    if command -v docker &>/dev/null; then
        print_success "Docker instalado: $(docker --version)"
    else
        print_error "Falha ao instalar Docker"
        return 1
    fi
}

ensure_docker_compose() {
    print_step "Instalando Docker Compose"
    
    if command -v docker-compose &>/dev/null || docker compose version &>/dev/null 2>&1; then
        print_success "Docker Compose já instalado"
        return 0
    fi
    
    print_info "Baixando Docker Compose..."
    local compose_version="v2.24.0"
    curl -L "https://github.com/docker/compose/releases/download/${compose_version}/docker-compose-$(uname -s)-$(uname -m)" \
        -o /usr/local/bin/docker-compose >> "$INSTALL_LOG" 2>&1
    chmod +x /usr/local/bin/docker-compose
    
    if command -v docker-compose &>/dev/null; then
        print_success "Docker Compose instalado: $(docker-compose --version)"
    else
        print_warning "Docker Compose standalone falhou, usando plugin"
    fi
}

ensure_nginx() {
    print_step "Instalando Nginx"
    
    if command -v nginx &>/dev/null; then
        print_success "Nginx já instalado"
        return 0
    fi
    
    case "$OS" in
        ubuntu|debian)
            apt-get install -y nginx >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|rocky|almalinux)
            yum install -y nginx >> "$INSTALL_LOG" 2>&1 || dnf install -y nginx >> "$INSTALL_LOG" 2>&1
            ;;
    esac
    
    systemctl start nginx >> "$INSTALL_LOG" 2>&1 || true
    systemctl enable nginx >> "$INSTALL_LOG" 2>&1 || true
    
    if command -v nginx &>/dev/null; then
        print_success "Nginx instalado"
    else
        print_error "Falha ao instalar Nginx"
    fi
}

ensure_certbot() {
    print_step "Instalando Certbot"
    
    if command -v certbot &>/dev/null; then
        print_success "Certbot já instalado"
        return 0
    fi
    
    case "$OS" in
        ubuntu|debian)
            apt-get install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1
            ;;
        centos|rhel|rocky|almalinux)
            yum install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || \
            dnf install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1
            ;;
    esac
    
    if command -v certbot &>/dev/null; then
        print_success "Certbot instalado"
    else
        print_warning "Certbot não instalado - SSL manual necessário"
    fi
}

# ============================================================================
# CONFIGURAÇÃO DO PROJETO
# ============================================================================

setup_project() {
    print_step "Configurando projeto OmniFlow"
    
    if [ ! -d "$APP_DIR" ]; then
        mkdir -p "$APP_DIR"
        print_success "Diretório criado: $APP_DIR"
    fi
    
    cd "$APP_DIR" || {
        print_error "Não foi possível acessar $APP_DIR"
        return 1
    }
    
    if [ -d ".git" ]; then
        print_info "Projeto existente encontrado. Atualizando..."
        git fetch --all >> "$INSTALL_LOG" 2>&1 || true
        git reset --hard origin/main >> "$INSTALL_LOG" 2>&1 || git reset --hard origin/master >> "$INSTALL_LOG" 2>&1 || true
        print_success "Projeto atualizado"
    else
        print_info "Clonando repositório..."
        if [ "$(ls -A . 2>/dev/null)" ]; then
            rm -rf ./* ./.[!.]* 2>/dev/null || true
        fi
        
        print_info "URL do repositório: $REPO_URL"
        
        if git clone "$REPO_URL" . >> "$INSTALL_LOG" 2>&1; then
            # Verificar se clone foi bem sucedido
            if [ -f "package.json" ]; then
                print_success "Repositório clonado com sucesso"
            else
                print_error "Clone parece ter falhado - package.json não encontrado"
                print_info "Verifique o log em: $INSTALL_LOG"
                return 1
            fi
        else
            print_error "Falha ao clonar repositório"
            print_info "Verifique se a URL está correta: $REPO_URL"
            print_info "Verifique o log em: $INSTALL_LOG"
            return 1
        fi
    fi
    
    # Verificação adicional de integridade
    if [ ! -f "package.json" ]; then
        print_error "Projeto não foi clonado corretamente"
        print_error "package.json não encontrado em $APP_DIR"
        return 1
    fi
    
    print_success "Projeto configurado em $APP_DIR"
}

setup_env() {
    print_step "Configurando variáveis de ambiente"
    
    cd "$APP_DIR" || return 1
    
    if [ -f ".env.example" ] && [ ! -f ".env" ]; then
        cp .env.example .env
        print_success "Arquivo .env criado a partir do exemplo"
    elif [ ! -f ".env" ]; then
        cat > .env << 'ENVEOF'
# OmniFlow Environment
NODE_ENV=production
PORT=3000
VITE_APP_NAME=OmniFlow Connect Pay
ENVEOF
        print_success "Arquivo .env criado"
    else
        print_success "Arquivo .env já existe"
    fi
}

install_dependencies() {
    print_step "Instalando dependências do projeto"
    
    cd "$APP_DIR" || return 1
    
    if [ ! -f "package.json" ]; then
        print_error "package.json não encontrado"
        print_error "O repositório pode não ter sido clonado corretamente"
        return 1
    fi
    
    print_info "Executando npm ci (instalação limpa)..."
    if npm ci >> "$INSTALL_LOG" 2>&1; then
        print_success "Dependências instaladas com npm ci"
    else
        print_warning "npm ci falhou, tentando npm install..."
        if npm install >> "$INSTALL_LOG" 2>&1; then
            print_success "Dependências instaladas com npm install"
        else
            print_error "Falha ao instalar dependências"
            print_info "Verifique o log em: $INSTALL_LOG"
            return 1
        fi
    fi
}

build_project() {
    print_step "Compilando projeto para produção"
    
    cd "$APP_DIR" || return 1
    
    if [ ! -f "package.json" ]; then
        print_error "package.json não encontrado"
        return 1
    fi
    
    print_info "Executando build..."
    if npm run build >> "$INSTALL_LOG" 2>&1; then
        print_success "Projeto compilado com sucesso"
        
        # Verificar se o build gerou os arquivos
        if [ -d "dist" ]; then
            print_success "Pasta dist criada com sucesso"
        else
            print_warning "Pasta dist não encontrada após build"
        fi
    else
        print_error "Falha ao compilar projeto"
        print_info "Verifique o log em: $INSTALL_LOG"
        return 1
    fi
}

# ============================================================================
# CONFIGURAÇÃO PM2
# ============================================================================

create_pm2_ecosystem() {
    print_step "Criando configuração PM2"
    
    cd "$APP_DIR" || return 1
    
    cat > ecosystem.config.js << 'PM2EOF'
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
    error_file: '/var/log/omniflow/error.log',
    out_file: '/var/log/omniflow/out.log',
    log_file: '/var/log/omniflow/combined.log',
    time: true
  }]
};
PM2EOF
    
    mkdir -p /var/log/omniflow
    print_success "Configuração PM2 criada"
}

configure_pm2() {
    print_step "Configurando PM2"
    
    cd "$APP_DIR" || return 1
    
    pm2 delete omniflow >> "$INSTALL_LOG" 2>&1 || true
    
    if pm2 start ecosystem.config.js >> "$INSTALL_LOG" 2>&1; then
        print_success "Aplicação iniciada com PM2"
    else
        print_error "Falha ao iniciar com PM2"
        return 1
    fi
    
    pm2 save >> "$INSTALL_LOG" 2>&1 || true
    pm2 startup >> "$INSTALL_LOG" 2>&1 || true
    
    print_success "PM2 configurado para auto-iniciar"
}

# ============================================================================
# CONFIGURAÇÃO NGINX
# ============================================================================

configure_nginx() {
    print_step "Configurando Nginx"
    
    local domain="${DOMAIN:-localhost}"
    
    cat > /etc/nginx/sites-available/omniflow << NGINXEOF
server {
    listen 80;
    server_name $domain www.$domain;
    
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    
    access_log /var/log/nginx/omniflow_access.log;
    error_log /var/log/nginx/omniflow_error.log;
    
    location / {
        root $APP_DIR/dist;
        try_files \$uri \$uri/ /index.html;
        
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
            expires 30d;
            add_header Cache-Control "public, immutable";
        }
    }
    
    location /api {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
    
    location /socket.io {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
    }
    
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml;
    gzip_min_length 1000;
}
NGINXEOF
    
    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/ 2>/dev/null || true
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    if nginx -t >> "$INSTALL_LOG" 2>&1; then
        systemctl reload nginx >> "$INSTALL_LOG" 2>&1 || true
        print_success "Nginx configurado para $domain"
    else
        print_error "Erro na configuração do Nginx"
        return 1
    fi
}

configure_ssl() {
    if [ -z "$DOMAIN" ] || [ "$DOMAIN" = "localhost" ]; then
        print_warning "SSL requer um domínio válido"
        return 1
    fi
    
    print_step "Configurando SSL com Let's Encrypt"
    
    # Verificar propagação DNS primeiro
    check_dns_propagation "$DOMAIN" || {
        print_warning "DNS não propagado. SSL será configurado quando o DNS estiver pronto."
        return 1
    }
    
    if ! command -v certbot &>/dev/null; then
        print_error "Certbot não instalado"
        return 1
    fi
    
    local email_ssl="${EMAIL:-admin@$DOMAIN}"
    
    print_info "Obtendo certificado para $DOMAIN..."
    if certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos --email "$email_ssl" >> "$INSTALL_LOG" 2>&1; then
        print_success "SSL configurado com sucesso"
        SSL_ENABLED=true
        
        (crontab -l 2>/dev/null; echo "0 12 * * * /usr/bin/certbot renew --quiet") | crontab -
        print_success "Renovação automática configurada"
    else
        print_error "Falha ao obter certificado SSL"
        print_info "Verifique se o DNS está apontado corretamente para este servidor"
        return 1
    fi
}

# ============================================================================
# PORTAINER
# ============================================================================

install_portainer() {
    print_step "Instalando Portainer"
    
    if ! command -v docker &>/dev/null; then
        print_error "Docker não instalado"
        return 1
    fi
    
    docker stop portainer 2>/dev/null || true
    docker rm portainer 2>/dev/null || true
    
    docker volume create portainer_data >> "$INSTALL_LOG" 2>&1 || true
    
    if docker run -d \
        --name portainer \
        --restart=always \
        -p 8000:8000 \
        -p 9443:9443 \
        -v /var/run/docker.sock:/var/run/docker.sock \
        -v portainer_data:/data \
        portainer/portainer-ce:latest >> "$INSTALL_LOG" 2>&1; then
        print_success "Portainer instalado"
        print_info "Acesse: https://$(get_server_ip):9443"
    else
        print_error "Falha ao instalar Portainer"
        return 1
    fi
}

# ============================================================================
# SCRIPTS DE MANUTENÇÃO
# ============================================================================

create_maintenance_scripts() {
    print_step "Criando scripts de manutenção"
    
    cat > /usr/local/bin/omniflow-backup << 'BACKUPEOF'
#!/bin/bash
BACKUP_DIR="/opt/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"
tar -czf "$BACKUP_DIR/omniflow_$DATE.tar.gz" -C /opt omniflow 2>/dev/null
find "$BACKUP_DIR" -type f -mtime +7 -delete 2>/dev/null
echo "Backup salvo em: $BACKUP_DIR/omniflow_$DATE.tar.gz"
BACKUPEOF
    chmod +x /usr/local/bin/omniflow-backup
    
    cat > /usr/local/bin/omniflow-update << 'UPDATEEOF'
#!/bin/bash
cd /opt/omniflow || exit 1
echo "Fazendo backup..."
omniflow-backup
echo "Atualizando código..."
git pull origin main 2>/dev/null || git pull origin master 2>/dev/null
echo "Instalando dependências..."
npm ci 2>/dev/null || npm install
echo "Compilando..."
npm run build
echo "Reiniciando..."
pm2 restart omniflow
echo "Atualização concluída!"
UPDATEEOF
    chmod +x /usr/local/bin/omniflow-update
    
    cat > /usr/local/bin/omniflow-health << 'HEALTHEOF'
#!/bin/bash
echo "=== OmniFlow Health Check ==="
echo ""
echo "--- PM2 Status ---"
pm2 status
echo ""
echo "--- Nginx Status ---"
systemctl status nginx --no-pager -l | head -10
echo ""
echo "--- Uso de Memória ---"
free -h
echo ""
echo "--- Uso de Disco ---"
df -h /
echo ""
echo "--- Portas em Uso ---"
ss -tuln | grep -E ':(80|443|3000)\s'
HEALTHEOF
    chmod +x /usr/local/bin/omniflow-health
    
    cat > /usr/local/bin/omniflow-diagnose << 'DIAGNOSEEOF'
#!/bin/bash
echo "=== OmniFlow Diagnóstico Completo ==="
echo ""
echo "--- Sistema ---"
uname -a
echo ""
echo "--- Node.js ---"
node -v 2>/dev/null || echo "Não instalado"
npm -v 2>/dev/null || echo "Não instalado"
echo ""
echo "--- PM2 ---"
pm2 -v 2>/dev/null || echo "Não instalado"
pm2 list 2>/dev/null
echo ""
echo "--- Docker ---"
docker -v 2>/dev/null || echo "Não instalado"
docker ps 2>/dev/null | head -5
echo ""
echo "--- Nginx ---"
nginx -v 2>&1
echo ""
echo "--- Logs Recentes ---"
tail -20 /var/log/omniflow/error.log 2>/dev/null || echo "Sem logs"
DIAGNOSEEOF
    chmod +x /usr/local/bin/omniflow-diagnose
    
    print_success "Scripts de manutenção criados"
    print_info "Comandos: omniflow-backup, omniflow-update, omniflow-health, omniflow-diagnose"
}

# ============================================================================
# UTILITÁRIOS
# ============================================================================

get_server_ip() {
    local ip=""
    ip=$(curl -s -4 --connect-timeout 5 ifconfig.me 2>/dev/null) || \
    ip=$(curl -s -4 --connect-timeout 5 icanhazip.com 2>/dev/null) || \
    ip=$(curl -s -4 --connect-timeout 5 ipecho.net/plain 2>/dev/null) || \
    ip=$(hostname -I 2>/dev/null | awk '{print $1}') || \
    ip="localhost"
    echo "$ip"
}

# ============================================================================
# MODOS DE INSTALAÇÃO
# ============================================================================

install_vps() {
    echo ""
    print_step "=== INSTALAÇÃO VPS COMPLETA ==="
    echo ""
    
    # Em modo CLI, usar valores de parâmetros; caso contrário, perguntar interativamente
    if [ "$CLI_MODE" = true ]; then
        print_info "Modo não-interativo detectado"
        if [ -z "$DOMAIN" ]; then
            DOMAIN=""
            print_info "Nenhum domínio especificado, usando IP do servidor"
        else
            print_info "Domínio: $DOMAIN"
        fi
        if [ "$SSL_ENABLED" = true ]; then
            print_info "SSL: Habilitado"
        fi
    else
        DOMAIN=$(robust_read "Digite o domínio (ou deixe vazio para IP)" "")
    fi
    
    check_prerequisites || {
        print_error "Pré-requisitos não atendidos"
        return 1
    }
    
    install_base_dependencies
    ensure_git
    ensure_nodejs
    ensure_nginx
    ensure_certbot
    
    setup_project || {
        print_error "Falha ao configurar projeto"
        return 1
    }
    
    setup_env
    install_dependencies || {
        print_error "Falha ao instalar dependências"
        return 1
    }
    
    build_project || {
        print_error "Falha ao compilar projeto"
        return 1
    }
    
    create_pm2_ecosystem
    configure_pm2
    configure_nginx
    
    if [ -n "$DOMAIN" ] && [ "$DOMAIN" != "" ]; then
        # Verificar DNS
        check_dns_propagation "$DOMAIN"
        
        # Em modo CLI, usar flag --ssl; caso contrário, perguntar
        if [ "$CLI_MODE" = true ]; then
            if [ "$SSL_ENABLED" = true ]; then
                configure_ssl
            fi
        else
            local setup_ssl=""
            setup_ssl=$(robust_read "Configurar SSL com Let's Encrypt? (s/n)" "s")
            if [ "$setup_ssl" = "s" ] || [ "$setup_ssl" = "S" ]; then
                configure_ssl
            fi
        fi
    fi
    
    create_maintenance_scripts
    
    # Em modo CLI, não instalar Portainer automaticamente (use --mode portainer separado)
    if [ "$CLI_MODE" != true ]; then
        local install_portainer_opt=""
        install_portainer_opt=$(robust_read "Instalar Portainer para gerenciar containers? (s/n)" "n")
        if [ "$install_portainer_opt" = "s" ] || [ "$install_portainer_opt" = "S" ]; then
            ensure_docker
            install_portainer
        fi
    fi
    
    show_summary
}

install_docker_mode() {
    echo ""
    print_step "=== INSTALAÇÃO DOCKER COMPOSE ==="
    echo ""
    
    ensure_docker
    ensure_docker_compose
    setup_project || {
        print_error "Falha ao configurar projeto"
        return 1
    }
    setup_env
    
    cd "$APP_DIR" || return 1
    
    if [ -f "docker-compose.yml" ]; then
        print_info "Iniciando containers..."
        docker-compose up -d >> "$INSTALL_LOG" 2>&1
        print_success "Containers iniciados"
    else
        print_error "docker-compose.yml não encontrado"
        return 1
    fi
    
    show_summary
}

install_localhost() {
    echo ""
    print_step "=== INSTALAÇÃO LOCALHOST/DESENVOLVIMENTO ==="
    echo ""
    
    ensure_git
    ensure_nodejs
    setup_project || {
        print_error "Falha ao configurar projeto"
        return 1
    }
    setup_env
    install_dependencies || {
        print_error "Falha ao instalar dependências"
        return 1
    }
    
    print_success "Ambiente de desenvolvimento configurado"
    print_info "Execute: cd $APP_DIR && npm run dev"
    
    show_donation
}

install_cpanel() {
    echo ""
    print_step "=== INSTRUÇÕES PARA CPANEL ==="
    echo ""
    
    cat << 'CPANELEOF'
    Para instalar no cPanel:
    
    1. No seu computador local:
       - Clone o repositório
       - Execute: npm ci && npm run build
       
    2. No cPanel:
       - Acesse File Manager
       - Navegue até public_html
       - Faça upload do conteúdo da pasta 'dist'
       
    3. Configure o .htaccess:
       <IfModule mod_rewrite.c>
         RewriteEngine On
         RewriteBase /
         RewriteRule ^index\.html$ - [L]
         RewriteCond %{REQUEST_FILENAME} !-f
         RewriteCond %{REQUEST_FILENAME} !-d
         RewriteRule . /index.html [L]
       </IfModule>
       
    4. Configure SSL no cPanel (Let's Encrypt)
    
    Documentação completa: MANUAL_INSTALL_CPANEL.md
CPANELEOF
    
    echo ""
    press_enter_to_continue
    show_donation
}

install_virtualbox() {
    echo ""
    print_step "=== INSTALAÇÃO VIRTUALBOX/VM ==="
    echo ""
    
    print_info "Para VirtualBox, siga os mesmos passos da instalação VPS."
    print_info "Configurações recomendadas da VM:"
    echo ""
    echo "    • RAM: 2GB mínimo (4GB recomendado)"
    echo "    • CPU: 2 cores"
    echo "    • Disco: 20GB"
    echo "    • Rede: Bridge Adapter"
    echo "    • SO: Ubuntu 22.04 LTS"
    echo ""
    
    # Em modo CLI, executar VPS diretamente
    if [ "$CLI_MODE" = true ]; then
        install_vps
        return
    fi
    
    local proceed=""
    proceed=$(robust_read "Continuar com instalação VPS? (s/n)" "s")
    
    if [ "$proceed" = "s" ] || [ "$proceed" = "S" ]; then
        install_vps
    else
        show_donation
    fi
}

# ============================================================================
# DIAGNÓSTICO
# ============================================================================

run_diagnostics() {
    echo ""
    print_step "=== DIAGNÓSTICO DO SISTEMA ==="
    echo ""
    
    echo -e "    ${WHITE}Sistema Operacional:${NC}"
    echo -e "    OS: $OS $OS_VERSION"
    echo -e "    Kernel: $(uname -r)"
    echo ""
    
    echo -e "    ${WHITE}Recursos:${NC}"
    echo -e "    RAM: $(free -h 2>/dev/null | awk '/^Mem:/{print $2}' || echo 'N/A')"
    echo -e "    Disco: $(df -h / 2>/dev/null | awk 'NR==2{print $4}' || echo 'N/A') livre"
    echo ""
    
    echo -e "    ${WHITE}Softwares:${NC}"
    echo -e "    Node.js: $(node -v 2>/dev/null || echo 'não instalado')"
    echo -e "    NPM: $(npm -v 2>/dev/null || echo 'não instalado')"
    echo -e "    PM2: $(pm2 -v 2>/dev/null || echo 'não instalado')"
    echo -e "    Docker: $(docker -v 2>/dev/null | cut -d' ' -f3 | tr -d ',' || echo 'não instalado')"
    echo -e "    Nginx: $(nginx -v 2>&1 | cut -d'/' -f2 || echo 'não instalado')"
    echo -e "    Git: $(git --version 2>/dev/null | cut -d' ' -f3 || echo 'não instalado')"
    echo ""
    
    echo -e "    ${WHITE}Portas:${NC}"
    for port in 80 443 3000 9443; do
        if ss -tuln 2>/dev/null | grep -q ":$port "; then
            echo -e "    Porta $port: ${GREEN}em uso${NC}"
        else
            echo -e "    Porta $port: ${YELLOW}livre${NC}"
        fi
    done
    echo ""
    
    echo -e "    ${WHITE}Serviços:${NC}"
    if systemctl is-active nginx &>/dev/null; then
        echo -e "    Nginx: ${GREEN}ativo${NC}"
    else
        echo -e "    Nginx: ${RED}inativo${NC}"
    fi
    
    if pm2 list 2>/dev/null | grep -q "omniflow"; then
        echo -e "    PM2 OmniFlow: ${GREEN}rodando${NC}"
    else
        echo -e "    PM2 OmniFlow: ${RED}não encontrado${NC}"
    fi
    
    if docker ps 2>/dev/null | grep -q "portainer"; then
        echo -e "    Portainer: ${GREEN}rodando${NC}"
    else
        echo -e "    Portainer: ${YELLOW}não instalado${NC}"
    fi
    echo ""
}

# ============================================================================
# SUMÁRIO FINAL
# ============================================================================

show_summary() {
    local ip=$(get_server_ip)
    
    echo ""
    echo -e "    ${GREEN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}           ${WHITE}✓ INSTALAÇÃO CONCLUÍDA COM SUCESSO!${NC}                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}                                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}Acesse sua aplicação:${NC}                                        ${GREEN}║${NC}"
    
    if [ -n "$DOMAIN" ] && [ "$DOMAIN" != "" ]; then
        if [ "$SSL_ENABLED" = true ]; then
            echo -e "    ${GREEN}║${NC}  ${WHITE}https://$DOMAIN${NC}                                     ${GREEN}║${NC}"
        else
            echo -e "    ${GREEN}║${NC}  ${WHITE}http://$DOMAIN${NC}                                      ${GREEN}║${NC}"
        fi
    else
        echo -e "    ${GREEN}║${NC}  ${WHITE}http://$ip${NC}                                           ${GREEN}║${NC}"
    fi
    
    echo -e "    ${GREEN}║${NC}                                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}Comandos úteis:${NC}                                              ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${WHITE}omniflow-health${NC}    - Verificar status                     ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${WHITE}omniflow-backup${NC}    - Fazer backup                         ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${WHITE}omniflow-update${NC}    - Atualizar sistema                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${WHITE}omniflow-diagnose${NC}  - Diagnóstico completo                 ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • ${WHITE}pm2 logs omniflow${NC}  - Ver logs em tempo real               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}Diretórios:${NC}                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • Aplicação: ${WHITE}$APP_DIR${NC}                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • Logs: ${WHITE}/var/log/omniflow/${NC}                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  • Backups: ${WHITE}/opt/backups/omniflow/${NC}                           ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    show_donation
}

# ============================================================================
# MENU PRINCIPAL
# ============================================================================

show_menu() {
    echo ""
    echo -e "    ${WHITE}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${WHITE}║${NC}                    ${CYAN}MENU DE INSTALAÇÃO${NC}                        ${WHITE}║${NC}"
    echo -e "    ${WHITE}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${GREEN}1)${NC} Instalação VPS Completa ${YELLOW}(Recomendado)${NC}                   ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Node.js + PM2 + Nginx + SSL + Portainer                   ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${GREEN}2)${NC} Instalação Docker Compose                                 ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Containers isolados                                        ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${GREEN}3)${NC} Instalação Localhost/Desenvolvimento                      ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Ambiente local para dev                                    ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${GREEN}4)${NC} Instruções cPanel                                         ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Para hosting compartilhado                                 ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${GREEN}5)${NC} Instalação VirtualBox/VM                                   ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Para ambiente de testes                                    ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${GREEN}6)${NC} Apenas Portainer                                          ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Gerenciador de containers Docker                           ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${BLUE}7)${NC} Diagnóstico do Sistema                                    ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}     Verificar ambiente e requisitos                            ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}  ${RED}0)${NC} Sair                                                       ${WHITE}║${NC}"
    echo -e "    ${WHITE}║${NC}                                                                ${WHITE}║${NC}"
    echo -e "    ${WHITE}╚════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

main_menu() {
    while true; do
        show_banner
        show_menu
        
        # Leitura direta - mais simples e confiável
        printf "    Escolha uma opção [0-7]: "
        local choice=""
        
        if [ -e /dev/tty ]; then
            IFS= read -r choice < /dev/tty 2>/dev/null || choice=""
        else
            IFS= read -r choice 2>/dev/null || choice=""
        fi
        
        # Limpar a entrada
        choice=$(echo "$choice" | tr -d '[:space:]\r\n')
        
        # Processar escolha
        case "$choice" in
            1)
                echo ""
                print_info "Iniciando instalação VPS completa..."
                sleep 1
                install_vps
                break
                ;;
            2)
                echo ""
                print_info "Iniciando instalação Docker..."
                sleep 1
                install_docker_mode
                break
                ;;
            3)
                echo ""
                print_info "Iniciando instalação Localhost..."
                sleep 1
                install_localhost
                break
                ;;
            4)
                echo ""
                install_cpanel
                break
                ;;
            5)
                echo ""
                print_info "Iniciando instalação VirtualBox..."
                sleep 1
                install_virtualbox
                break
                ;;
            6)
                echo ""
                print_info "Instalando Portainer..."
                sleep 1
                ensure_docker
                install_portainer
                show_donation
                break
                ;;
            7)
                echo ""
                detect_os
                run_diagnostics
                press_enter_to_continue
                ;;
            0|q|Q|exit|sair)
                echo ""
                print_info "Instalação cancelada pelo usuário"
                show_donation
                exit 0
                ;;
            "")
                echo ""
                print_warning "Entrada vazia. Digite um número de 0 a 7."
                sleep 2
                ;;
            *)
                echo ""
                print_error "Opção inválida: '$choice'"
                print_info "Digite um número de 0 a 7."
                sleep 2
                ;;
        esac
    done
}

# ============================================================================
# CLI / ARGUMENTOS
# ============================================================================

show_help() {
    echo ""
    echo "OmniFlow Connect Pay - Instalador v$VERSION"
    echo ""
    echo "Uso: $0 [opções]"
    echo ""
    echo "Modos de instalação:"
    echo "  --mode vps         Instalação VPS completa"
    echo "  --mode docker      Instalação Docker Compose"
    echo "  --mode localhost   Instalação para desenvolvimento"
    echo "  --mode cpanel      Mostrar instruções cPanel"
    echo "  --mode virtualbox  Instalação VirtualBox/VM"
    echo "  --mode portainer   Instalar apenas Portainer"
    echo "  --mode diagnose    Executar diagnóstico"
    echo ""
    echo "Atalhos (compatibilidade):"
    echo "  --vps              Igual a --mode vps"
    echo "  --docker           Igual a --mode docker"
    echo "  --localhost        Igual a --mode localhost"
    echo "  --cpanel           Igual a --mode cpanel"
    echo "  --virtualbox       Igual a --mode virtualbox"
    echo "  --portainer        Igual a --mode portainer"
    echo "  --diagnose         Igual a --mode diagnose"
    echo ""
    echo "Opções adicionais:"
    echo "  --domain DOMINIO   Definir domínio"
    echo "  --email EMAIL      Email para SSL Let's Encrypt"
    echo "  --ssl              Habilitar SSL (requer --domain)"
    echo "  -h, --help         Mostrar esta ajuda"
    echo ""
    echo "Exemplos:"
    echo "  $0                                      # Menu interativo"
    echo "  $0 --mode vps --domain meu.site --ssl   # VPS com SSL"
    echo "  $0 --vps --domain meu.site              # VPS com domínio"
    echo "  $0 --docker                             # Docker Compose"
    echo "  $0 --mode localhost                     # Desenvolvimento local"
    echo ""
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            --mode)
                CLI_MODE=true
                case "$2" in
                    vps)
                        INSTALL_TYPE="vps"
                        ;;
                    docker)
                        INSTALL_TYPE="docker"
                        ;;
                    localhost)
                        INSTALL_TYPE="localhost"
                        ;;
                    cpanel)
                        INSTALL_TYPE="cpanel"
                        ;;
                    virtualbox)
                        INSTALL_TYPE="virtualbox"
                        ;;
                    portainer)
                        INSTALL_TYPE="portainer"
                        ;;
                    diagnose)
                        INSTALL_TYPE="diagnose"
                        ;;
                    *)
                        echo "Modo inválido: $2"
                        echo "Modos válidos: vps, docker, localhost, cpanel, virtualbox, portainer, diagnose"
                        exit 1
                        ;;
                esac
                shift 2
                ;;
            --vps)
                CLI_MODE=true
                INSTALL_TYPE="vps"
                shift
                ;;
            --docker)
                CLI_MODE=true
                INSTALL_TYPE="docker"
                shift
                ;;
            --localhost)
                CLI_MODE=true
                INSTALL_TYPE="localhost"
                shift
                ;;
            --cpanel)
                CLI_MODE=true
                INSTALL_TYPE="cpanel"
                shift
                ;;
            --virtualbox)
                CLI_MODE=true
                INSTALL_TYPE="virtualbox"
                shift
                ;;
            --portainer)
                CLI_MODE=true
                INSTALL_TYPE="portainer"
                shift
                ;;
            --diagnose)
                CLI_MODE=true
                INSTALL_TYPE="diagnose"
                shift
                ;;
            --domain)
                DOMAIN="$2"
                shift 2
                ;;
            --email)
                EMAIL="$2"
                shift 2
                ;;
            --ssl)
                SSL_ENABLED=true
                shift
                ;;
            -h|--help)
                show_help
                exit 0
                ;;
            *)
                shift
                ;;
        esac
    done
}

# ============================================================================
# FUNÇÃO PRINCIPAL
# ============================================================================

main() {
    # Inicializar log PRIMEIRO
    init_log
    
    # Parsear argumentos
    parse_args "$@"
    
    # Reset cores do terminal
    tput init 2>/dev/null || true
    
    # Mostrar avisos ANTES de qualquer verificação
    show_license_warning
    show_no_support_warning
    show_donation
    
    # Aguardar usuário ver os avisos
    sleep 3
    
    # Mostrar banner
    show_banner
    
    # Verificar root PRIMEIRO (exceto localhost)
    if [ "$INSTALL_TYPE" != "localhost" ]; then
        check_root
    fi
    
    # Verificar reboot pendente
    check_reboot_required
    
    # Detectar SO
    detect_os
    
    # Modo CLI ou Menu interativo
    if [ "$CLI_MODE" = true ]; then
        case "$INSTALL_TYPE" in
            vps)
                install_vps
                ;;
            docker)
                install_docker_mode
                ;;
            localhost)
                install_localhost
                ;;
            cpanel)
                install_cpanel
                ;;
            virtualbox)
                install_virtualbox
                ;;
            portainer)
                ensure_docker
                install_portainer
                show_donation
                ;;
            diagnose)
                run_diagnostics
                ;;
        esac
    else
        main_menu
    fi
}

# Executar
main "$@"
