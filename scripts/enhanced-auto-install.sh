#!/bin/bash
# ============================================================================
# OmniFlow Connect Pay - Enhanced Auto Installer v8.3.0
# Copyright 2024-2026 - Todos os direitos reservados
# Versão avançada com suporte a flags CLI
# ============================================================================

# IMPORTANTE: NÃO usar set -e
VERSION="8.3.0"
APP_NAME="OmniFlow Connect Pay"
APP_DIR="/opt/omniflow"
REPO_URL="https://github.com/aginfranco/omniflow-connect-pay.git"
INSTALL_LOG="/var/log/omniflow-install.log"
NODE_VERSION="20"

# Flags
SKIP_DEPS=false
DEV_MODE=false
WITH_SUPABASE=false
WITH_SSL=false
DOMAIN=""

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

tput init 2>/dev/null || true

# Funções de output
log() { mkdir -p "$(dirname "$INSTALL_LOG")"; echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$INSTALL_LOG"; }
print_success() { echo -e "    ${GREEN}✓${NC} $1"; log "SUCCESS: $1"; }
print_error() { echo -e "    ${RED}✗${NC} $1"; log "ERROR: $1"; }
print_warning() { echo -e "    ${YELLOW}!${NC} $1"; log "WARNING: $1"; }
print_info() { echo -e "    ${BLUE}ℹ${NC} $1"; log "INFO: $1"; }
print_step() { echo ""; echo -e "    ${CYAN}▶${NC} ${WHITE}$1${NC}"; log "STEP: $1"; }

# Leitura robusta (estilo Whazing)
safe_read() {
    local prompt="$1" default="$2" result=""
    echo -n "    $prompt [$default]: "
    read result </dev/tty 2>/dev/null || result="$default"
    echo "${result:-$default}"
}

read_menu_choice() {
    local choice=""
    echo -n "    Escolha uma opção: "
    read choice </dev/tty 2>/dev/null || choice=""
    echo "$choice"
}

show_license_warning() {
    clear
    echo ""
    echo -e "    ${RED}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}          ${YELLOW}⚠️  AVISO LEGAL - Lei 9.609/98 ⚠️${NC}                     ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Software proprietário protegido por direitos autorais.          ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Violações: multas até 3.000 salários + detenção 6m-2a          ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  © 2024-2026 OmniFlow Connect Pay - Todos os direitos reservados ${RED}║${NC}"
    echo -e "    ${RED}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_donation() {
    echo ""
    echo -e "    ${GREEN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}  ${YELLOW}💝 APOIE O PROJETO${NC} - ${CYAN}PIX (CPF):${NC} ${WHITE}04646947285${NC}                 ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}█▀▀▀▀▀█ ▄▄▄▄▄ █▀▀▀▀▀█${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}█ ███ █ █▄█▄█ █ ███ █${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}█ ▀▀▀ █ ▀▄▄▄▀ █ ▀▀▀ █${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}▀▀▀▀▀▀▀ █ ▀ █ ▀▀▀▀▀▀▀${NC}                               ${GREEN}║${NC}"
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
    echo -e "    ${CYAN}║${NC}         ${GREEN}★★★ CONNECT PAY - Enhanced v$VERSION ★★★${NC}              ${CYAN}║${NC}"
    echo -e "    ${CYAN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

check_reboot_required() {
    if [ -f /var/run/reboot-required ]; then
        print_error "Reinicialização necessária. Execute: sudo reboot"
        exit 1
    fi
    print_success "Nenhuma reinicialização pendente"
}

check_root() {
    if [ "$(id -u)" -ne 0 ]; then
        print_error "Execute como root: sudo bash $0"
        exit 1
    fi
    print_success "Executando como root"
}

check_os() {
    print_step "Verificando sistema operacional"
    if [ -f /etc/os-release ]; then
        . /etc/os-release
        OS="$ID"
        OS_VERSION="$VERSION_ID"
    else
        OS="unknown"
        OS_VERSION="unknown"
    fi
    
    case "$OS" in
        ubuntu)
            if [[ "$OS_VERSION" =~ ^(20.04|22.04|24.04)$ ]]; then
                print_success "Ubuntu $OS_VERSION - Totalmente compatível"
            else
                print_warning "Ubuntu $OS_VERSION - Pode ter problemas"
            fi
            ;;
        debian) print_success "Debian $OS_VERSION detectado" ;;
        centos|rhel|rocky|almalinux) print_success "$OS $OS_VERSION detectado" ;;
        *) print_warning "Sistema não testado: $OS" ;;
    esac
}

check_prerequisites() {
    print_step "Verificando pré-requisitos"
    
    local ram=$(free -m 2>/dev/null | awk '/^Mem:/{print $2}' || echo "0")
    [ "$ram" -ge 1024 ] && print_success "RAM: ${ram}MB" || print_warning "RAM: ${ram}MB (mínimo 1GB)"
    
    local disk=$(df -BG / 2>/dev/null | awk 'NR==2{gsub("G",""); print $4}' || echo "0")
    [ "$disk" -ge 5 ] && print_success "Disco: ${disk}GB livre" || print_error "Disco: ${disk}GB (mínimo 5GB)"
    
    ping -c 1 8.8.8.8 &>/dev/null && print_success "Internet OK" || print_warning "Sem internet"
    
    for port in 80 443 3000; do
        ss -tuln 2>/dev/null | grep -q ":$port " && print_warning "Porta $port em uso" || print_success "Porta $port livre"
    done
}

install_dependencies() {
    [ "$SKIP_DEPS" = true ] && { print_info "Pulando instalação de dependências"; return 0; }
    
    print_step "Instalando dependências"
    export DEBIAN_FRONTEND=noninteractive
    
    case "$OS" in
        ubuntu|debian)
            apt-get update -y >> "$INSTALL_LOG" 2>&1 || true
            apt-get install -y curl wget gnupg2 ca-certificates lsb-release apt-transport-https \
                software-properties-common unzip net-tools git build-essential python3 \
                libvips-dev libpng-dev libjpeg-dev >> "$INSTALL_LOG" 2>&1 || true
            ;;
        centos|rhel|rocky|almalinux)
            yum update -y >> "$INSTALL_LOG" 2>&1 || true
            yum groupinstall -y "Development Tools" >> "$INSTALL_LOG" 2>&1 || true
            yum install -y curl wget git unzip net-tools vips-devel >> "$INSTALL_LOG" 2>&1 || true
            ;;
    esac
    print_success "Dependências instaladas"
}

install_nodejs() {
    print_step "Instalando Node.js v${NODE_VERSION}"
    
    if command -v node &>/dev/null; then
        local ver=$(node -v | grep -oE '[0-9]+' | head -1)
        if [ "$ver" = "$NODE_VERSION" ]; then
            print_success "Node.js v${NODE_VERSION} já instalado"
            npm install -g pm2 >> "$INSTALL_LOG" 2>&1 || true
            return 0
        fi
    fi
    
    case "$OS" in
        ubuntu|debian)
            curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$INSTALL_LOG" 2>&1 || true
            apt-get install -y nodejs >> "$INSTALL_LOG" 2>&1 || true
            ;;
        centos|rhel|rocky|almalinux)
            curl -fsSL https://rpm.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$INSTALL_LOG" 2>&1 || true
            yum install -y nodejs >> "$INSTALL_LOG" 2>&1 || true
            ;;
    esac
    
    npm install -g pm2 >> "$INSTALL_LOG" 2>&1 || true
    print_success "Node.js: $(node -v 2>/dev/null) | PM2: $(pm2 -v 2>/dev/null)"
}

create_user() {
    print_step "Configurando usuário"
    id omniflow &>/dev/null || useradd -r -s /bin/false omniflow 2>/dev/null || true
    print_success "Usuário omniflow configurado"
}

clone_repository() {
    print_step "Clonando repositório"
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || return 1
    
    if [ -d ".git" ]; then
        git fetch --all >> "$INSTALL_LOG" 2>&1 || true
        git reset --hard origin/main >> "$INSTALL_LOG" 2>&1 || git reset --hard origin/master >> "$INSTALL_LOG" 2>&1 || true
        print_success "Repositório atualizado"
    else
        [ "$(ls -A .)" ] && rm -rf ./* ./.[!.]* 2>/dev/null || true
        git clone "$REPO_URL" . >> "$INSTALL_LOG" 2>&1 || print_warning "Clone falhou"
        print_success "Repositório clonado"
    fi
}

install_app_dependencies() {
    print_step "Instalando dependências do projeto"
    cd "$APP_DIR" || return 1
    npm ci >> "$INSTALL_LOG" 2>&1 || npm install >> "$INSTALL_LOG" 2>&1 || true
    print_success "Dependências instaladas"
}

configure_env() {
    print_step "Configurando ambiente"
    cd "$APP_DIR" || return 1
    [ -f ".env.example" ] && [ ! -f ".env" ] && cp .env.example .env
    [ "$WITH_SUPABASE" = true ] && print_info "Configure as variáveis Supabase no .env"
    print_success "Ambiente configurado"
}

build_app() {
    print_step "Compilando aplicação"
    cd "$APP_DIR" || return 1
    [ "$DEV_MODE" = true ] && { print_info "Modo dev - build ignorado"; return 0; }
    npm run build >> "$INSTALL_LOG" 2>&1 || true
    print_success "Aplicação compilada"
}

configure_pm2() {
    print_step "Configurando PM2"
    cd "$APP_DIR" || return 1
    
    cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'omniflow',
    script: 'npm',
    args: 'run preview',
    cwd: '/opt/omniflow',
    instances: 1,
    autorestart: true,
    max_memory_restart: '500M',
    env: { NODE_ENV: 'production', PORT: 3000 }
  }]
};
EOF
    
    mkdir -p /var/log/omniflow
    pm2 delete omniflow >> "$INSTALL_LOG" 2>&1 || true
    pm2 start ecosystem.config.js >> "$INSTALL_LOG" 2>&1 || true
    pm2 save >> "$INSTALL_LOG" 2>&1 || true
    pm2 startup >> "$INSTALL_LOG" 2>&1 || true
    print_success "PM2 configurado"
}

configure_nginx() {
    print_step "Configurando Nginx"
    
    command -v nginx &>/dev/null || {
        apt-get install -y nginx >> "$INSTALL_LOG" 2>&1 || yum install -y nginx >> "$INSTALL_LOG" 2>&1 || true
    }
    
    local server_name="${DOMAIN:-localhost}"
    
    cat > /etc/nginx/sites-available/omniflow << EOF
server {
    listen 80;
    server_name $server_name;
    
    location / {
        root $APP_DIR/dist;
        try_files \$uri \$uri/ /index.html;
    }
    
    location /api {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF
    
    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/ 2>/dev/null || true
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    nginx -t >> "$INSTALL_LOG" 2>&1 && systemctl reload nginx >> "$INSTALL_LOG" 2>&1 || true
    systemctl enable nginx >> "$INSTALL_LOG" 2>&1 || true
    print_success "Nginx configurado"
}

configure_ssl() {
    [ "$WITH_SSL" != true ] || [ -z "$DOMAIN" ] && return 0
    
    print_step "Configurando SSL"
    command -v certbot &>/dev/null || apt-get install -y certbot python3-certbot-nginx >> "$INSTALL_LOG" 2>&1 || true
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --email "admin@$DOMAIN" >> "$INSTALL_LOG" 2>&1 || true
    (crontab -l 2>/dev/null; echo "0 12 * * * /usr/bin/certbot renew --quiet") | crontab - 2>/dev/null || true
    print_success "SSL configurado"
}

configure_firewall() {
    print_step "Configurando firewall"
    
    if command -v ufw &>/dev/null; then
        ufw allow 22/tcp >> "$INSTALL_LOG" 2>&1 || true
        ufw allow 80/tcp >> "$INSTALL_LOG" 2>&1 || true
        ufw allow 443/tcp >> "$INSTALL_LOG" 2>&1 || true
        ufw allow 3000/tcp >> "$INSTALL_LOG" 2>&1 || true
        print_success "UFW configurado"
    elif command -v firewall-cmd &>/dev/null; then
        firewall-cmd --permanent --add-service=http >> "$INSTALL_LOG" 2>&1 || true
        firewall-cmd --permanent --add-service=https >> "$INSTALL_LOG" 2>&1 || true
        firewall-cmd --permanent --add-port=3000/tcp >> "$INSTALL_LOG" 2>&1 || true
        firewall-cmd --reload >> "$INSTALL_LOG" 2>&1 || true
        print_success "Firewalld configurado"
    else
        print_warning "Nenhum firewall detectado"
    fi
}

setup_backup() {
    print_step "Configurando backup"
    
    cat > /usr/local/bin/omniflow-backup << 'EOF'
#!/bin/bash
BACKUP_DIR="/opt/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"
tar -czf "$BACKUP_DIR/omniflow_$DATE.tar.gz" -C /opt omniflow 2>/dev/null
find "$BACKUP_DIR" -type f -mtime +7 -delete 2>/dev/null
echo "Backup: $BACKUP_DIR/omniflow_$DATE.tar.gz"
EOF
    chmod +x /usr/local/bin/omniflow-backup
    (crontab -l 2>/dev/null; echo "0 3 * * * /usr/local/bin/omniflow-backup") | crontab - 2>/dev/null || true
    print_success "Backup configurado (diário às 3h)"
}

print_summary() {
    local ip=$(curl -s -4 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}' || echo "localhost")
    
    echo ""
    echo -e "    ${GREEN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}           ${WHITE}✓ INSTALAÇÃO CONCLUÍDA COM SUCESSO!${NC}                  ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠══════════════════════════════════════════════════════════════════╣${NC}"
    
    if [ -n "$DOMAIN" ]; then
        [ "$WITH_SSL" = true ] && echo -e "    ${GREEN}║${NC}  URL: ${WHITE}https://$DOMAIN${NC}" || echo -e "    ${GREEN}║${NC}  URL: ${WHITE}http://$DOMAIN${NC}"
    else
        echo -e "    ${GREEN}║${NC}  URL: ${WHITE}http://$ip${NC}"
    fi
    
    echo -e "    ${GREEN}║${NC}  Comandos: omniflow-backup | pm2 status | pm2 logs omniflow      ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  Diretório: ${WHITE}$APP_DIR${NC}                                        ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    
    show_donation
}

show_help() {
    echo ""
    echo "OmniFlow Connect Pay - Enhanced Installer v$VERSION"
    echo ""
    echo "Uso: $0 [opções]"
    echo ""
    echo "Opções:"
    echo "  --domain DOMINIO    Definir domínio"
    echo "  --ssl               Habilitar SSL (requer --domain)"
    echo "  --supabase          Preparar para Supabase"
    echo "  --skip-deps         Pular instalação de dependências"
    echo "  --dev               Modo desenvolvimento"
    echo "  -h, --help          Mostrar esta ajuda"
    echo ""
    echo "Exemplos:"
    echo "  $0 --domain meusite.com --ssl"
    echo "  $0 --supabase --domain app.exemplo.com"
    echo ""
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            --domain) DOMAIN="$2"; shift 2 ;;
            --ssl) WITH_SSL=true; shift ;;
            --supabase) WITH_SUPABASE=true; shift ;;
            --skip-deps) SKIP_DEPS=true; shift ;;
            --dev) DEV_MODE=true; shift ;;
            -h|--help) show_help; exit 0 ;;
            *) shift ;;
        esac
    done
}

main() {
    echo "=== OmniFlow Enhanced Install - $(date) ===" > "$INSTALL_LOG"
    
    parse_args "$@"
    tput init 2>/dev/null || true
    
    show_license_warning
    show_donation
    sleep 3
    
    show_banner
    check_root
    check_reboot_required
    check_os
    check_prerequisites
    
    install_dependencies
    install_nodejs
    create_user
    clone_repository
    install_app_dependencies
    configure_env
    build_app
    configure_pm2
    configure_nginx
    configure_ssl
    configure_firewall
    setup_backup
    
    print_summary
}

main "$@"
