#!/bin/bash

# ============================================================================
# OmniFlow Auto-Installer v8.0.0
# Professional installation script with comprehensive error handling
# ============================================================================

set -o pipefail

readonly VERSION="8.0.0"
readonly APP_DIR="/opt/omniflow"
readonly BACKUP_DIR="/opt/omniflow-backups"
readonly PORTAINER_PORT=9443
readonly REPO_URL="https://github.com/aginfranco/omniflow-connect-pay.git"

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a
export NEEDRESTART_SUSPEND=1

readonly RED='\033[0;31m' GREEN='\033[0;32m' YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m' CYAN='\033[0;36m' WHITE='\033[1;37m' NC='\033[0m'

INSTALL_LOG="" OS="" OS_VERSION="" CURRENT_STEP=0 TOTAL_STEPS=1
STEP_NAMES=() DOMAIN="" EMAIL="" INSTALL_SSL=false CLI_MODE=false MODE=""

init_log() {
    for dir in "/tmp" "/var/log" "$HOME" "."; do
        if [ -d "$dir" ] && [ -w "$dir" ]; then
            INSTALL_LOG="${dir}/omniflow-install-$(date +%Y%m%d_%H%M%S).log"
            touch "$INSTALL_LOG" 2>/dev/null && break
        fi
    done
    [ -z "$INSTALL_LOG" ] && INSTALL_LOG="/dev/null"
    echo "OmniFlow v${VERSION} - $(date)" > "$INSTALL_LOG"
}

log() { [ -n "$INSTALL_LOG" ] && echo "[$(date '+%H:%M:%S')] $*" >> "$INSTALL_LOG" 2>/dev/null; }
print_success() { echo -e "    ${GREEN}✓${NC} $1"; log "OK: $1"; }
print_error() { echo -e "    ${RED}✗${NC} $1"; log "ERR: $1"; }
print_warning() { echo -e "    ${YELLOW}!${NC} $1"; log "WARN: $1"; }
print_info() { echo -e "    ${BLUE}ℹ${NC} $1"; log "INFO: $1"; }

print_step() {
    local step_name="$1" found=false
    for name in "${STEP_NAMES[@]}"; do [ "$name" = "$step_name" ] && found=true && break; done
    [ "$found" = false ] && CURRENT_STEP=$((CURRENT_STEP + 1)) && STEP_NAMES+=("$step_name")
    echo -e "\n    ${CYAN}[${CURRENT_STEP}/${TOTAL_STEPS}]${NC} ${WHITE}${step_name}${NC}"
    log "STEP ${CURRENT_STEP}/${TOTAL_STEPS}: ${step_name}"
}

safe_read() {
    local prompt="$1" var_name="$2" default="$3" input=""
    [ -t 0 ] && read -r -p "$prompt" input || { exec < /dev/tty 2>/dev/null && read -r -p "$prompt" input || input="$default"; }
    [ -z "$input" ] && input="$default"
    eval "$var_name=\"$input\""
}

read_menu_choice() {
    local choice=""
    [ -t 0 ] && read -r -p "${1:-Escolha: }" choice || { exec < /dev/tty 2>/dev/null && read -r -p "${1:-Escolha: }" choice; }
    echo "$choice" | tr -d '[:space:]'
}

detect_os() {
    OS="" OS_VERSION=""
    if [ -f /etc/os-release ]; then
        while IFS='=' read -r key value; do
            value=$(echo "$value" | tr -d '"')
            case "$key" in ID) OS="$value" ;; VERSION_ID) OS_VERSION="$value" ;; esac
        done < /etc/os-release
    elif command -v sw_vers &>/dev/null; then
        OS="macos"; OS_VERSION=$(sw_vers -productVersion 2>/dev/null)
    fi
    OS=$(echo "$OS" | tr '[:upper:]' '[:lower:]')
    [ -z "$OS" ] && OS="linux"
    echo -e "    ${WHITE}Sistema:${NC} $OS $OS_VERSION"
}

check_root() {
    [ "$EUID" -ne 0 ] && [ "$OS" != "macos" ] && echo -e "\n    ${RED}Execute como root: sudo bash $0${NC}\n" && exit 1
}

get_server_ip() {
    local ip=""
    ip=$(hostname -I 2>/dev/null | awk '{print $1}' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$')
    [ -z "$ip" ] && ip=$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' | head -1)
    [ -z "$ip" ] && ip=$(ifconfig 2>/dev/null | grep -Eo 'inet [0-9.]+' | grep -v '127.0.0.1' | awk '{print $2}' | head -1)
    [ -z "$ip" ] && ip=$(curl -s --connect-timeout 3 ifconfig.me 2>/dev/null)
    [ -z "$ip" ] && ip="127.0.0.1"
    echo "$ip"
}

show_recovery_menu() {
    echo -e "\n    ${RED}Falha: $1${NC}\n"
    echo -e "    ${CYAN}1)${NC} Tentar novamente  ${CYAN}2)${NC} Pular  ${CYAN}3)${NC} Menu  ${CYAN}4)${NC} Sair\n"
    local choice; choice=$(read_menu_choice "    Escolha [1-4]: ")
    case "$choice" in 1) return 0 ;; 2) return 2 ;; 3) return 3 ;; 4) exit 1 ;; *) return 0 ;; esac
}

try_with_retry() {
    local func="$1" attempt=1
    while [ $attempt -le 3 ]; do
        $func && return 0
        [ $attempt -lt 3 ] && print_warning "Tentativa $attempt/3 falhou" && sleep 2
        attempt=$((attempt + 1))
    done
    show_recovery_menu "Falha após 3 tentativas"
    local r=$?
    case $r in 0) try_with_retry "$func" ;; 2) return 0 ;; 3) main_menu; exit 0 ;; esac
    return 1
}

install_base_dependencies() {
    print_step "Instalando dependências base"
    case $OS in
        ubuntu|debian)
            apt-get update -y >> "$INSTALL_LOG" 2>&1 || { apt-get --fix-broken install -y >> "$INSTALL_LOG" 2>&1; apt-get update -y >> "$INSTALL_LOG" 2>&1; }
            apt-get install -y curl wget gnupg2 ca-certificates lsb-release apt-transport-https unzip net-tools >> "$INSTALL_LOG" 2>&1 ;;
        centos|rhel|almalinux|rocky|fedora)
            dnf install -y curl wget gnupg2 ca-certificates unzip net-tools >> "$INSTALL_LOG" 2>&1 || yum install -y curl wget gnupg2 ca-certificates unzip net-tools >> "$INSTALL_LOG" 2>&1 ;;
    esac
    print_success "Dependências base instaladas"
}

ensure_git() {
    command -v git &>/dev/null && print_success "Git: $(git --version 2>/dev/null | head -1)" && return 0
    print_step "Instalando Git"
    case $OS in
        ubuntu|debian) apt-get update -y >> "$INSTALL_LOG" 2>&1; apt-get install -y git >> "$INSTALL_LOG" 2>&1 ;;
        centos|rhel|almalinux|rocky|fedora) dnf install -y git >> "$INSTALL_LOG" 2>&1 || yum install -y git >> "$INSTALL_LOG" 2>&1 ;;
        macos) xcode-select --install 2>/dev/null; sleep 3 ;;
    esac
    command -v git &>/dev/null && print_success "Git instalado" && return 0
    print_error "Falha ao instalar Git" && return 1
}

ensure_nodejs() {
    if command -v node &>/dev/null; then
        local v=$(node -v 2>/dev/null | grep -oE '[0-9]+' | head -1)
        [ -n "$v" ] && [ "$v" -ge 18 ] && print_success "Node.js: $(node -v)" && return 0
    fi
    print_step "Instalando Node.js 18 LTS"
    case $OS in
        ubuntu|debian)
            curl -fsSL https://deb.nodesource.com/setup_18.x -o /tmp/ns.sh 2>/dev/null && bash /tmp/ns.sh >> "$INSTALL_LOG" 2>&1 && rm -f /tmp/ns.sh
            apt-get update -y >> "$INSTALL_LOG" 2>&1; apt-get install -y nodejs >> "$INSTALL_LOG" 2>&1
            command -v node &>/dev/null || apt-get install -y nodejs npm >> "$INSTALL_LOG" 2>&1 ;;
        centos|rhel|almalinux|rocky|fedora)
            curl -fsSL https://rpm.nodesource.com/setup_18.x | bash - >> "$INSTALL_LOG" 2>&1
            dnf install -y nodejs >> "$INSTALL_LOG" 2>&1 || yum install -y nodejs >> "$INSTALL_LOG" 2>&1 ;;
        macos) brew install node@18 >> "$INSTALL_LOG" 2>&1 ;;
    esac
    command -v npm &>/dev/null && npm install -g pm2 >> "$INSTALL_LOG" 2>&1
    command -v node &>/dev/null && print_success "Node.js: $(node -v)" && return 0
    print_error "Falha ao instalar Node.js" && return 1
}

ensure_docker() {
    command -v docker &>/dev/null && docker info &>/dev/null 2>&1 && print_success "Docker: $(docker --version | head -1)" && return 0
    print_step "Instalando Docker"
    for pkg in docker docker-engine docker.io containerd runc docker-ce; do
        apt-get remove -y $pkg >> "$INSTALL_LOG" 2>&1 || dnf remove -y $pkg >> "$INSTALL_LOG" 2>&1 || true
    done
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh 2>/dev/null && sh /tmp/get-docker.sh >> "$INSTALL_LOG" 2>&1 && rm -f /tmp/get-docker.sh
    systemctl daemon-reload >> "$INSTALL_LOG" 2>&1; systemctl start docker >> "$INSTALL_LOG" 2>&1; systemctl enable docker >> "$INSTALL_LOG" 2>&1
    local w=0; while [ $w -lt 30 ]; do docker info &>/dev/null 2>&1 && break; sleep 2; w=$((w+2)); done
    [ -n "$SUDO_USER" ] && usermod -aG docker "$SUDO_USER" 2>/dev/null
    docker info &>/dev/null 2>&1 && print_success "Docker instalado!" && return 0
    print_error "Docker não está rodando" && return 1
}

ensure_docker_compose() {
    docker compose version &>/dev/null 2>&1 && print_success "Docker Compose OK" && return 0
    command -v docker-compose &>/dev/null && print_success "docker-compose OK" && return 0
    print_step "Instalando Docker Compose"
    apt-get install -y docker-compose-plugin >> "$INSTALL_LOG" 2>&1 || dnf install -y docker-compose-plugin >> "$INSTALL_LOG" 2>&1 || true
    docker compose version &>/dev/null 2>&1 && print_success "Docker Compose instalado" && return 0
    curl -L "https://github.com/docker/compose/releases/download/v2.24.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose >> "$INSTALL_LOG" 2>&1
    chmod +x /usr/local/bin/docker-compose 2>/dev/null
    print_success "docker-compose instalado" && return 0
}

ensure_nginx() {
    command -v nginx &>/dev/null && print_success "Nginx OK" && return 0
    print_step "Instalando Nginx"
    apt-get install -y nginx >> "$INSTALL_LOG" 2>&1 || dnf install -y nginx >> "$INSTALL_LOG" 2>&1
    systemctl enable nginx >> "$INSTALL_LOG" 2>&1; systemctl start nginx >> "$INSTALL_LOG" 2>&1
    command -v nginx &>/dev/null && print_success "Nginx instalado" && return 0
    print_error "Falha Nginx" && return 1
}

ensure_certbot() {
    command -v certbot &>/dev/null && print_success "Certbot OK" && return 0
    print_step "Instalando Certbot"
    apt-get install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || dnf install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1
    print_success "Certbot instalado" && return 0
}

install_portainer() {
    print_step "Instalando Portainer"
    docker info &>/dev/null 2>&1 || { print_error "Docker não rodando!"; return 1; }
    docker stop portainer >> "$INSTALL_LOG" 2>&1; docker rm -f portainer >> "$INSTALL_LOG" 2>&1
    docker volume create portainer_data >> "$INSTALL_LOG" 2>&1
    docker run -d --name portainer --restart=always -p 8000:8000 -p ${PORTAINER_PORT}:9443 \
        -v /var/run/docker.sock:/var/run/docker.sock -v portainer_data:/data portainer/portainer-ce:latest >> "$INSTALL_LOG" 2>&1
    local w=0; while [ $w -lt 60 ]; do
        docker ps | grep -q "portainer.*Up" && curl -k -s --connect-timeout 3 "https://127.0.0.1:${PORTAINER_PORT}" >/dev/null 2>&1 && break
        sleep 3; w=$((w+3))
    done
    if docker ps | grep -q "portainer.*Up"; then
        local ip=$(get_server_ip)
        print_success "Portainer instalado!"
        echo -e "\n    ${GREEN}URL: https://${ip}:${PORTAINER_PORT}${NC}"
        echo -e "    ${YELLOW}Use HTTPS e crie senha no primeiro acesso${NC}\n"
        return 0
    fi
    print_error "Portainer falhou" && return 1
}

setup_project() {
    print_step "Configurando projeto"
    mkdir -p "$APP_DIR"; cd "$APP_DIR" || return 1
    [ -d ".git" ] && git pull >> "$INSTALL_LOG" 2>&1 || git clone "$REPO_URL" . >> "$INSTALL_LOG" 2>&1
    print_success "Código obtido"
}

setup_env() {
    print_step "Configurando ambiente"
    cd "$APP_DIR" || return 1
    [ -f ".env" ] && print_info ".env já existe" && return 0
    [ -f ".env.example" ] && cp .env.example .env
    print_success "Ambiente configurado"
}

install_dependencies() {
    print_step "Instalando dependências npm"
    cd "$APP_DIR" || return 1
    npm install >> "$INSTALL_LOG" 2>&1 && print_success "Dependências instaladas" && return 0
    rm -rf node_modules package-lock.json; npm install >> "$INSTALL_LOG" 2>&1
    print_success "Dependências instaladas"
}

build_project() {
    print_step "Compilando projeto"
    cd "$APP_DIR" || return 1
    npm run build >> "$INSTALL_LOG" 2>&1 && print_success "Compilado" && return 0
    print_error "Falha ao compilar" && return 1
}

configure_nginx() {
    print_step "Configurando Nginx"
    local ip=$(get_server_ip) name="${DOMAIN:-$ip}"
    cat > /etc/nginx/sites-available/omniflow << EOF
server { listen 80; server_name $name; root $APP_DIR/dist; index index.html;
  location / { try_files \$uri \$uri/ /index.html; }
  location /api { proxy_pass http://127.0.0.1:3000; proxy_http_version 1.1; proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection 'upgrade'; proxy_set_header Host \$host; }
}
EOF
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null
    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/omniflow
    nginx -t >> "$INSTALL_LOG" 2>&1 && systemctl reload nginx >> "$INSTALL_LOG" 2>&1
    print_success "Nginx configurado"
}

configure_pm2() {
    print_step "Configurando PM2"
    cd "$APP_DIR" || return 1
    pm2 delete omniflow >> "$INSTALL_LOG" 2>&1 || true
    pm2 start npm --name omniflow -- run preview >> "$INSTALL_LOG" 2>&1
    pm2 save >> "$INSTALL_LOG" 2>&1; pm2 startup >> "$INSTALL_LOG" 2>&1
    print_success "PM2 configurado"
}

create_maintenance_scripts() {
    print_step "Criando scripts de manutenção"
    cat > /usr/local/bin/omniflow-backup << 'EOF'
#!/bin/bash
mkdir -p /opt/omniflow-backups; cd /opt/omniflow
tar -czf "/opt/omniflow-backups/omniflow-$(date +%Y%m%d_%H%M%S).tar.gz" --exclude=node_modules .
find /opt/omniflow-backups -name "*.tar.gz" -mtime +7 -delete
echo "Backup criado!"
EOF
    chmod +x /usr/local/bin/omniflow-backup
    cat > /usr/local/bin/omniflow-update << 'EOF'
#!/bin/bash
cd /opt/omniflow; omniflow-backup; git pull; npm install; npm run build
pm2 restart omniflow 2>/dev/null; systemctl reload nginx 2>/dev/null
echo "Atualizado!"
EOF
    chmod +x /usr/local/bin/omniflow-update
    cat > /usr/local/bin/omniflow-health << 'EOF'
#!/bin/bash
echo "=== OmniFlow Health ==="
echo -n "Nginx: "; systemctl is-active nginx 2>/dev/null || echo "N/A"
echo -n "Docker: "; docker info >/dev/null 2>&1 && echo "OK" || echo "Parado"
echo -n "PM2: "; pm2 list 2>/dev/null | grep -q omniflow && echo "OK" || echo "Parado"
EOF
    chmod +x /usr/local/bin/omniflow-health
    (crontab -l 2>/dev/null | grep -v omniflow-backup; echo "0 3 * * * /usr/local/bin/omniflow-backup") | crontab - 2>/dev/null
    print_success "Scripts criados"
}

show_banner() {
    clear
    echo -e "${CYAN}"
    echo '    ╔══════════════════════════════════════════════════════════╗'
    echo '    ║   ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗║'
    echo '    ║  ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗║'
    echo '    ║  ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║║'
    echo '    ║  ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝║'
    echo -e "    ║          ${WHITE}Auto-Installer v${VERSION}${CYAN}                          ║"
    echo '    ╚══════════════════════════════════════════════════════════╝'
    echo -e "${NC}"
    echo -e "    ${YELLOW}PIX: aginfranco@gmail.com${NC}\n"
}

show_summary() {
    local ip=$(get_server_ip)
    echo -e "\n    ${GREEN}╔═══════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}          ${WHITE}INSTALAÇÃO CONCLUÍDA!${NC}                        ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠═══════════════════════════════════════════════════════╣${NC}"
    [ -n "$DOMAIN" ] && echo -e "    ${GREEN}║${NC}  URL: ${WHITE}https://${DOMAIN}${NC}" || echo -e "    ${GREEN}║${NC}  URL: ${WHITE}http://${ip}${NC}"
    echo -e "    ${GREEN}║${NC}  Dir: ${WHITE}${APP_DIR}${NC}"
    echo -e "    ${GREEN}║${NC}  Comandos: omniflow-update, omniflow-backup, omniflow-health"
    echo -e "    ${GREEN}╚═══════════════════════════════════════════════════════╝${NC}\n"
}

install_vps() {
    TOTAL_STEPS=10 CURRENT_STEP=0 STEP_NAMES=()
    echo -e "\n    ${WHITE}Instalação VPS Completa${NC}\n"; detect_os
    safe_read "    Domínio (ou ENTER para IP): " DOMAIN ""
    try_with_retry install_base_dependencies; try_with_retry ensure_git; try_with_retry ensure_nodejs
    try_with_retry ensure_docker; try_with_retry ensure_nginx; try_with_retry ensure_certbot
    try_with_retry setup_project; try_with_retry setup_env; try_with_retry install_dependencies
    try_with_retry build_project; try_with_retry configure_nginx; try_with_retry configure_pm2
    try_with_retry create_maintenance_scripts; show_summary
}

install_portainer_only() {
    TOTAL_STEPS=3 CURRENT_STEP=0 STEP_NAMES=()
    echo -e "\n    ${WHITE}Instalação Portainer${NC}\n"; detect_os
    try_with_retry install_base_dependencies; try_with_retry ensure_docker; try_with_retry install_portainer
}

install_docker_compose_mode() {
    TOTAL_STEPS=5 CURRENT_STEP=0 STEP_NAMES=()
    echo -e "\n    ${WHITE}Docker Compose${NC}\n"; detect_os
    try_with_retry install_base_dependencies; try_with_retry ensure_git
    try_with_retry ensure_docker; try_with_retry ensure_docker_compose; try_with_retry setup_project
    cd "$APP_DIR"; docker compose up -d >> "$INSTALL_LOG" 2>&1 || docker-compose up -d >> "$INSTALL_LOG" 2>&1
    echo -e "\n    ${GREEN}Containers iniciados!${NC} Acesse: http://$(get_server_ip)\n"
}

install_localhost() {
    TOTAL_STEPS=4 CURRENT_STEP=0 STEP_NAMES=()
    echo -e "\n    ${WHITE}Desenvolvimento Local${NC}\n"; detect_os
    try_with_retry ensure_git; try_with_retry ensure_nodejs
    local dir="${HOME}/omniflow"
    git clone "$REPO_URL" "$dir" >> "$INSTALL_LOG" 2>&1 || { cd "$dir"; git pull >> "$INSTALL_LOG" 2>&1; }
    cd "$dir"; npm install >> "$INSTALL_LOG" 2>&1
    echo -e "\n    ${GREEN}Pronto!${NC} cd $dir && npm run dev\n    Acesse: http://localhost:5173\n"
}

install_virtualbox() { install_vps; }

install_cpanel() {
    echo -e "\n    ${WHITE}cPanel/Hospedagem${NC}\n"
    echo -e "    1. Clone: git clone $REPO_URL"
    echo -e "    2. npm install && npm run build"
    echo -e "    3. Upload dist/ para public_html/"
    echo -e "    4. Configure .htaccess para SPA\n"
    safe_read "    ENTER para voltar..." dummy ""
}

run_diagnostics() {
    echo -e "\n    ${CYAN}=== DIAGNÓSTICO ===${NC}\n"; detect_os
    echo -e "\n    ${WHITE}Software:${NC}"
    echo -n "    Git: "; command -v git &>/dev/null && echo -e "${GREEN}$(git --version | head -1)${NC}" || echo -e "${RED}NÃO${NC}"
    echo -n "    Node: "; command -v node &>/dev/null && echo -e "${GREEN}$(node -v)${NC}" || echo -e "${RED}NÃO${NC}"
    echo -n "    Docker: "; command -v docker &>/dev/null && echo -e "${GREEN}$(docker --version | head -1)${NC}" || echo -e "${RED}NÃO${NC}"
    echo -n "    Nginx: "; command -v nginx &>/dev/null && echo -e "${GREEN}OK${NC}" || echo -e "${YELLOW}NÃO${NC}"
    echo -e "\n    ${WHITE}Serviços:${NC}"
    echo -n "    Docker: "; docker info &>/dev/null 2>&1 && echo -e "${GREEN}RODANDO${NC}" || echo -e "${RED}PARADO${NC}"
    echo -n "    Portainer: "; docker ps 2>/dev/null | grep -q portainer && echo -e "${GREEN}RODANDO${NC}" || echo -e "${YELLOW}NÃO${NC}"
    echo -e "\n    ${WHITE}Rede:${NC}"
    echo -e "    IP: ${WHITE}$(get_server_ip)${NC}"
    echo -e "\n    ${WHITE}Disco:${NC}"; df -h / | tail -1 | awk '{print "    " $5 " usado de " $2}'
    echo ""; safe_read "    ENTER para voltar..." dummy ""
}

show_menu() {
    show_banner
    echo -e "    ${WHITE}Escolha:${NC}\n"
    echo -e "    ${CYAN}1)${NC} VPS/Servidor    ${CYAN}2)${NC} Portainer    ${CYAN}3)${NC} Docker Compose"
    echo -e "    ${CYAN}4)${NC} cPanel          ${CYAN}5)${NC} Localhost    ${CYAN}6)${NC} VirtualBox"
    echo -e "    ${CYAN}7)${NC} Diagnóstico     ${CYAN}0)${NC} Sair\n"
}

main_menu() {
    while true; do
        show_menu; local c=$(read_menu_choice "    [0-7]: ")
        case "$c" in
            1) install_vps ;; 2) install_portainer_only ;; 3) install_docker_compose_mode ;;
            4) install_cpanel ;; 5) install_localhost ;; 6) install_virtualbox ;;
            7) run_diagnostics ;; 0) echo -e "\n    ${GREEN}Até logo!${NC}\n"; exit 0 ;;
            *) print_warning "Opção inválida"; sleep 1 ;;
        esac
    done
}

show_help() { echo -e "\nUso: $0 [--mode=vps|portainer|docker|cpanel|localhost|virtualbox] [--domain=DOMAIN] [--ssl]\n"; }

parse_args() {
    for arg in "$@"; do
        case $arg in
            --mode=*) CLI_MODE=true; MODE="${arg#*=}" ;;
            --domain=*) DOMAIN="${arg#*=}" ;;
            --email=*) EMAIL="${arg#*=}" ;;
            --ssl) INSTALL_SSL=true ;;
            --help|-h) show_help; exit 0 ;;
        esac
    done
}

main() {
    init_log; parse_args "$@"
    if [ "$CLI_MODE" = true ]; then
        [ "$OS" != "macos" ] && check_root; detect_os
        case "$MODE" in
            vps) install_vps ;; portainer) install_portainer_only ;; docker) install_docker_compose_mode ;;
            cpanel) install_cpanel ;; localhost) install_localhost ;; virtualbox) install_virtualbox ;;
            *) echo "Modo inválido: $MODE"; show_help; exit 1 ;;
        esac
    else
        show_banner; [ "$OS" != "macos" ] && check_root; main_menu
    fi
}

main "$@"
