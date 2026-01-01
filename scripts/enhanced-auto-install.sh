#!/bin/bash
#===============================================================================
# OmniFlow Connect Pay - Instalador Avançado v8.2.0
# Copyright © 2024-2026 - Todos os direitos reservados
# Suporte: Ubuntu 20.04+, Debian 10+, CentOS 8+, RHEL 8+
#===============================================================================

set -e

# Configuração
VERSION="8.2.0"
APP_NAME="omniflow"
APP_DIR="/opt/omniflow"
APP_USER="omniflow"
NODE_VERSION="20"
LOG_FILE="/var/log/omniflow-install.log"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

# Flags
USE_SUPABASE=false
SETUP_SSL=false
DOMAIN=""
SKIP_DEPS=false
DEV_MODE=false

#===============================================================================
# UTILIDADES
#===============================================================================

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$LOG_FILE"; }
print_header() { echo -e "\n    ${BLUE}═══════════════════════════════════════════════════════════════${NC}"; echo -e "    ${WHITE}$1${NC}"; echo -e "    ${BLUE}═══════════════════════════════════════════════════════════════${NC}"; }
print_success() { echo -e "    ${GREEN}✓${NC} $1"; log "SUCCESS: $1"; }
print_error() { echo -e "    ${RED}✗${NC} $1"; log "ERROR: $1"; }
print_warning() { echo -e "    ${YELLOW}!${NC} $1"; log "WARNING: $1"; }
print_info() { echo -e "    ${BLUE}ℹ${NC} $1"; log "INFO: $1"; }
print_step() { echo -e "\n    ${CYAN}▶${NC} ${WHITE}$1${NC}"; log "STEP: $1"; }

if [ ! -t 0 ]; then
    exec < /dev/tty
fi

#===============================================================================
# AVISOS LEGAIS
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

#===============================================================================
# VERIFICAÇÕES
#===============================================================================

check_root() {
    if [ "$EUID" -ne 0 ]; then
        print_error "Este script deve ser executado como root (sudo)"
        exit 1
    fi
}

check_os() {
    print_step "Verificando sistema operacional"
    
    if [ -f /etc/os-release ]; then
        OS=$(grep -E "^ID=" /etc/os-release | cut -d'=' -f2 | tr -d '"')
        OS_VERSION=$(grep -E "^VERSION_ID=" /etc/os-release | cut -d'=' -f2 | tr -d '"')
        OS_MAJOR=$(echo "$OS_VERSION" | cut -d'.' -f1)
    else
        print_error "Não foi possível detectar o sistema operacional"
        exit 1
    fi
    
    case $OS in
        ubuntu)
            if [ "$OS_MAJOR" -lt 20 ]; then
                print_error "Ubuntu $OS_VERSION não suportado. Mínimo: 20.04"
                exit 1
            fi
            ;;
        debian)
            if [ "$OS_MAJOR" -lt 10 ]; then
                print_error "Debian $OS_VERSION não suportado. Mínimo: 10"
                exit 1
            fi
            ;;
        centos|rhel|almalinux|rocky)
            if [ "$OS_MAJOR" -lt 8 ]; then
                print_error "$OS $OS_VERSION não suportado. Mínimo: 8"
                exit 1
            fi
            ;;
        *)
            print_warning "Sistema $OS não testado oficialmente"
            ;;
    esac
    
    print_success "Sistema: $OS $OS_VERSION"
}

check_prerequisites() {
    print_step "Verificando pré-requisitos"
    local errors=0
    
    local kernel_version=$(uname -r | cut -d'.' -f1-2)
    print_info "Kernel: $kernel_version"
    
    local disk_free_kb=$(df / | tail -1 | awk '{print $4}')
    local disk_free_gb=$((disk_free_kb / 1024 / 1024))
    if [ "$disk_free_kb" -lt 5242880 ]; then
        print_error "Espaço insuficiente: ${disk_free_gb}GB. Mínimo: 5GB"
        errors=$((errors + 1))
    else
        print_success "Espaço em disco: ${disk_free_gb}GB"
    fi
    
    local ram_mb=$(free -m | awk '/^Mem:/{print $2}')
    if [ "$ram_mb" -lt 2048 ]; then
        print_warning "RAM baixa: ${ram_mb}MB. Recomendado: 2GB+"
    else
        print_success "Memória RAM: ${ram_mb}MB"
    fi
    
    if curl -s --connect-timeout 5 https://google.com > /dev/null 2>&1; then
        print_success "Conexão com internet: OK"
    else
        print_error "Sem conexão com internet"
        errors=$((errors + 1))
    fi
    
    for port in 80 443 3000; do
        if ss -tuln 2>/dev/null | grep -q ":$port "; then
            print_warning "Porta $port em uso"
        else
            print_success "Porta $port disponível"
        fi
    done
    
    return $errors
}

#===============================================================================
# ARGUMENTOS
#===============================================================================

show_help() {
    echo ""
    echo "OmniFlow Connect Pay - Instalador Avançado v$VERSION"
    echo ""
    echo "Uso: $0 [opções]"
    echo ""
    echo "Opções:"
    echo "  --with-supabase     Configurar para uso com Supabase"
    echo "  --domain=DOMINIO    Configurar domínio personalizado"
    echo "  --ssl               Configurar SSL com Let's Encrypt"
    echo "  --skip-deps         Pular instalação de dependências"
    echo "  --dev               Modo desenvolvimento"
    echo "  --help              Mostrar esta ajuda"
    echo ""
}

parse_args() {
    while [ $# -gt 0 ]; do
        case "$1" in
            --with-supabase) USE_SUPABASE=true ;;
            --domain=*) DOMAIN="${1#*=}" ;;
            --ssl) SETUP_SSL=true ;;
            --skip-deps) SKIP_DEPS=true ;;
            --dev) DEV_MODE=true ;;
            --help|-h) show_help; exit 0 ;;
            *) print_warning "Opção desconhecida: $1" ;;
        esac
        shift
    done
}

#===============================================================================
# INSTALAÇÃO DE DEPENDÊNCIAS
#===============================================================================

install_dependencies() {
    if [ "$SKIP_DEPS" = true ]; then
        print_info "Pulando instalação de dependências"
        return 0
    fi
    
    print_step "Instalando dependências do sistema"
    
    case $OS in
        ubuntu|debian)
            apt-get update -y >> "$LOG_FILE" 2>&1
            apt-get install -y \
                curl wget gnupg2 ca-certificates lsb-release \
                apt-transport-https software-properties-common \
                unzip net-tools git \
                build-essential python3 python3-pip \
                libvips-dev libpng-dev libjpeg-dev \
                >> "$LOG_FILE" 2>&1
            ;;
        centos|rhel|almalinux|rocky)
            dnf groupinstall -y "Development Tools" >> "$LOG_FILE" 2>&1 || \
            yum groupinstall -y "Development Tools" >> "$LOG_FILE" 2>&1
            dnf install -y curl wget gnupg2 ca-certificates unzip net-tools git python3 \
                vips-devel libpng-devel libjpeg-devel >> "$LOG_FILE" 2>&1 || \
            yum install -y curl wget gnupg2 ca-certificates unzip net-tools git python3 \
                vips-devel libpng-devel libjpeg-devel >> "$LOG_FILE" 2>&1
            ;;
    esac
    
    print_success "Dependências instaladas (build-essential, libvips)"
}

install_nodejs() {
    print_step "Instalando Node.js v$NODE_VERSION LTS"
    
    case $OS in
        ubuntu|debian)
            curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$LOG_FILE" 2>&1
            apt-get install -y nodejs >> "$LOG_FILE" 2>&1
            ;;
        centos|rhel|almalinux|rocky)
            curl -fsSL https://rpm.nodesource.com/setup_${NODE_VERSION}.x | bash - >> "$LOG_FILE" 2>&1
            dnf install -y nodejs >> "$LOG_FILE" 2>&1 || yum install -y nodejs >> "$LOG_FILE" 2>&1
            ;;
    esac
    
    npm install -g pm2 >> "$LOG_FILE" 2>&1
    
    print_success "Node.js: $(node -v), NPM: $(npm -v), PM2: $(pm2 -v)"
}

#===============================================================================
# CONFIGURAÇÃO DO PROJETO
#===============================================================================

create_user() {
    print_step "Configurando usuário do sistema"
    
    if id "$APP_USER" &>/dev/null; then
        print_info "Usuário $APP_USER já existe"
    else
        useradd -r -m -d /home/$APP_USER -s /bin/bash $APP_USER >> "$LOG_FILE" 2>&1
        print_success "Usuário $APP_USER criado"
    fi
}

clone_repository() {
    print_step "Clonando repositório"
    
    if [ -d "$APP_DIR/.git" ]; then
        print_info "Repositório existente, atualizando..."
        cd "$APP_DIR"
        git fetch origin >> "$LOG_FILE" 2>&1
        git reset --hard origin/main >> "$LOG_FILE" 2>&1 || git reset --hard origin/master >> "$LOG_FILE" 2>&1
    else
        rm -rf "$APP_DIR" 2>/dev/null
        git clone https://github.com/aginfranco/omniflow-connect-pay.git "$APP_DIR" >> "$LOG_FILE" 2>&1
    fi
    
    chown -R $APP_USER:$APP_USER "$APP_DIR"
    print_success "Repositório configurado em $APP_DIR"
}

install_app_dependencies() {
    print_step "Instalando dependências do projeto"
    
    cd "$APP_DIR"
    
    rm -rf node_modules 2>/dev/null
    
    if [ -f "package-lock.json" ]; then
        print_info "Usando npm ci..."
        if npm ci >> "$LOG_FILE" 2>&1; then
            print_success "Dependências instaladas com npm ci"
            return 0
        fi
    fi
    
    print_info "Usando npm install..."
    npm install >> "$LOG_FILE" 2>&1
    
    print_success "Dependências instaladas"
}

configure_env() {
    print_step "Configurando variáveis de ambiente"
    
    cd "$APP_DIR"
    
    if [ -f ".env" ]; then
        print_info "Arquivo .env já existe"
        return 0
    fi
    
    cat > .env << EOF
NODE_ENV=production
PORT=3000
VITE_SUPABASE_URL=${SUPABASE_URL:-}
VITE_SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY:-}
SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY:-}
DOMAIN=${DOMAIN:-}
EOF

    if [ "$USE_SUPABASE" = true ]; then
        print_warning "Configure as credenciais Supabase em $APP_DIR/.env"
    fi
    
    chown $APP_USER:$APP_USER .env
    chmod 600 .env
    
    print_success "Arquivo .env criado"
}

build_app() {
    print_step "Compilando aplicação"
    
    cd "$APP_DIR"
    
    if npm run build >> "$LOG_FILE" 2>&1; then
        print_success "Build concluído"
    else
        print_error "Falha no build. Verifique $LOG_FILE"
        exit 1
    fi
}

#===============================================================================
# PM2
#===============================================================================

configure_pm2() {
    print_step "Configurando PM2"
    
    mkdir -p /var/log/omniflow
    chown $APP_USER:$APP_USER /var/log/omniflow
    
    cat > "$APP_DIR/ecosystem.config.js" << 'EOF'
module.exports = {
  apps: [{
    name: 'omniflow',
    script: 'npm',
    args: 'run preview',
    cwd: '/opt/omniflow',
    user: 'omniflow',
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
    merge_logs: true
  }]
};
EOF
    
    chown $APP_USER:$APP_USER "$APP_DIR/ecosystem.config.js"
    
    pm2 delete omniflow >> "$LOG_FILE" 2>&1 || true
    
    cd "$APP_DIR"
    sudo -u $APP_USER pm2 start ecosystem.config.js >> "$LOG_FILE" 2>&1
    sudo -u $APP_USER pm2 save >> "$LOG_FILE" 2>&1
    
    pm2 startup systemd -u $APP_USER --hp /home/$APP_USER >> "$LOG_FILE" 2>&1 || true
    
    print_success "PM2 configurado com restart automático"
}

#===============================================================================
# NGINX
#===============================================================================

configure_nginx() {
    print_step "Configurando Nginx"
    
    case $OS in
        ubuntu|debian) apt-get install -y nginx >> "$LOG_FILE" 2>&1 ;;
        centos|rhel|*) dnf install -y nginx >> "$LOG_FILE" 2>&1 || yum install -y nginx >> "$LOG_FILE" 2>&1 ;;
    esac
    
    local server_name="${DOMAIN:-_}"
    
    cat > /etc/nginx/sites-available/omniflow << EOF
upstream omniflow_backend {
    server 127.0.0.1:3000;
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
    gzip_types text/plain text/css application/json application/javascript text/xml;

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
    }

    location /health {
        access_log off;
        return 200 'OK';
    }
}
EOF

    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/ 2>/dev/null || true
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    nginx -t >> "$LOG_FILE" 2>&1
    systemctl enable nginx >> "$LOG_FILE" 2>&1
    systemctl restart nginx >> "$LOG_FILE" 2>&1
    
    print_success "Nginx configurado"
}

configure_ssl() {
    if [ "$SETUP_SSL" = true ] && [ -n "$DOMAIN" ]; then
        print_step "Configurando SSL"
        
        case $OS in
            ubuntu|debian) apt-get install -y certbot python3-certbot-nginx >> "$LOG_FILE" 2>&1 ;;
            centos|rhel|*) dnf install -y certbot python3-certbot-nginx >> "$LOG_FILE" 2>&1 || true ;;
        esac
        
        if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --email "admin@$DOMAIN" >> "$LOG_FILE" 2>&1; then
            print_success "SSL configurado para $DOMAIN"
            (crontab -l 2>/dev/null; echo "0 12 * * * /usr/bin/certbot renew --quiet") | crontab -
        else
            print_warning "Falha ao configurar SSL"
        fi
    fi
}

configure_firewall() {
    print_step "Configurando firewall"
    
    if command -v ufw &>/dev/null; then
        ufw allow 22/tcp >> "$LOG_FILE" 2>&1
        ufw allow 80/tcp >> "$LOG_FILE" 2>&1
        ufw allow 443/tcp >> "$LOG_FILE" 2>&1
        ufw --force enable >> "$LOG_FILE" 2>&1
        print_success "UFW configurado"
    elif command -v firewall-cmd &>/dev/null; then
        firewall-cmd --permanent --add-service=http >> "$LOG_FILE" 2>&1
        firewall-cmd --permanent --add-service=https >> "$LOG_FILE" 2>&1
        firewall-cmd --reload >> "$LOG_FILE" 2>&1
        print_success "Firewalld configurado"
    else
        print_info "Nenhum firewall detectado"
    fi
}

setup_backup() {
    print_step "Configurando backup automático"
    
    cat > /usr/local/bin/omniflow-backup << 'EOF'
#!/bin/bash
BACKUP_DIR="/var/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"

tar -czf "$BACKUP_DIR/omniflow_$DATE.tar.gz" -C /opt omniflow --exclude='node_modules' --exclude='.git'
ls -t "$BACKUP_DIR"/omniflow_*.tar.gz | tail -n +8 | xargs -r rm

echo "Backup criado: $BACKUP_DIR/omniflow_$DATE.tar.gz"
EOF
    
    chmod +x /usr/local/bin/omniflow-backup
    
    (crontab -l 2>/dev/null | grep -v omniflow-backup; echo "0 3 * * * /usr/local/bin/omniflow-backup >> /var/log/omniflow/backup.log 2>&1") | crontab -
    
    print_success "Backup diário configurado (3:00 AM)"
}

#===============================================================================
# RESUMO
#===============================================================================

print_summary() {
    local ip=$(curl -s ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo ""
    print_header "INSTALAÇÃO CONCLUÍDA - OmniFlow v$VERSION"
    echo ""
    echo -e "    ${WHITE}Acesso:${NC}"
    if [ -n "$DOMAIN" ]; then
        echo -e "    • App: ${CYAN}https://$DOMAIN${NC}"
    else
        echo -e "    • App: ${CYAN}http://$ip${NC}"
    fi
    echo ""
    echo -e "    ${WHITE}Diretório:${NC} $APP_DIR"
    echo -e "    ${WHITE}Usuário:${NC} $APP_USER"
    echo -e "    ${WHITE}Logs:${NC} /var/log/omniflow/"
    echo ""
    echo -e "    ${WHITE}Comandos:${NC}"
    echo -e "    • ${YELLOW}pm2 status${NC}           - Ver status"
    echo -e "    • ${YELLOW}pm2 logs omniflow${NC}    - Ver logs"
    echo -e "    • ${YELLOW}pm2 restart omniflow${NC} - Reiniciar"
    echo -e "    • ${YELLOW}omniflow-backup${NC}      - Criar backup"
    echo ""
    
    if [ "$USE_SUPABASE" = true ]; then
        echo -e "    ${YELLOW}⚠ Configure as credenciais Supabase em:${NC}"
        echo -e "    ${WHITE}$APP_DIR/.env${NC}"
        echo ""
    fi
    
    show_donation
}

#===============================================================================
# MAIN
#===============================================================================

main() {
    mkdir -p "$(dirname "$LOG_FILE")"
    echo "=== OmniFlow Enhanced Install - $(date) ===" > "$LOG_FILE"
    
    parse_args "$@"
    
    show_license_warning
    show_donation
    
    print_header "OmniFlow Connect Pay - Instalador Avançado v$VERSION"
    
    check_root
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
