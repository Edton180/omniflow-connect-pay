#!/bin/bash

# ========================================
# OmniFlow Enhanced Auto-Installer v2.1
# Suporte com e sem Supabase
# Suporta execução via pipe: curl ... | sudo bash
# ========================================

# NÃO usar set -e - causa problemas
# set -e  # REMOVIDO

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Configurações
APP_NAME="OmniFlow"
APP_DIR="/opt/omniflow"
APP_USER="omniflow"
NODE_VERSION="18"

# Flags de instalação
WITH_SUPABASE=true
WITH_SSL=false
DOMAIN=""
SKIP_DEPS=false
DEV_MODE=false

# Redirecionar stdin para terminal se executando via pipe
if [ ! -t 0 ] && [ -e /dev/tty ]; then
    exec 0</dev/tty
    echo -e "${BLUE}ℹ Modo pipe detectado - redirecionando para terminal${NC}"
fi

# ========================================
# Funções de Utilidade
# ========================================

print_header() {
    echo ""
    echo -e "${CYAN}═══════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}    $APP_NAME - Enhanced Auto Installer v2.1${NC}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════${NC}"
    echo ""
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_info() {
    echo -e "${YELLOW}ℹ $1${NC}"
}

print_step() {
    echo -e "${BLUE}▶ $1${NC}"
}

check_root() {
    if [[ $EUID -ne 0 ]]; then
        print_error "Este script precisa ser executado como root"
        print_info "Use: sudo bash $0"
        exit 1
    fi
}

check_os() {
    if [[ -f /etc/os-release ]]; then
        . /etc/os-release
        OS=$ID
        VER=$VERSION_ID
    else
        print_error "Sistema operacional não suportado"
        exit 1
    fi

    if [[ "$OS" != "ubuntu" ]] && [[ "$OS" != "debian" ]] && [[ "$OS" != "centos" ]] && [[ "$OS" != "rhel" ]]; then
        print_error "Este instalador suporta: Ubuntu, Debian, CentOS, RHEL"
        exit 1
    fi

    print_success "Sistema operacional: $OS $VER"
}

show_help() {
    echo "Uso: $0 [OPTIONS]"
    echo ""
    echo "Opções:"
    echo "  --with-supabase       Instalar com Supabase (padrão)"
    echo "  --no-supabase         Instalar sem Supabase (PostgreSQL local)"
    echo "  --domain DOMAIN       Configurar domínio"
    echo "  --ssl                 Instalar certificado SSL"
    echo "  --skip-deps           Pular instalação de dependências"
    echo "  --dev                 Modo desenvolvimento"
    echo "  --help                Mostrar esta ajuda"
    echo ""
    echo "Exemplos:"
    echo "  $0 --with-supabase"
    echo "  $0 --no-supabase --domain omniflow.com --ssl"
    exit 0
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            --with-supabase)
                WITH_SUPABASE=true
                shift
                ;;
            --no-supabase)
                WITH_SUPABASE=false
                shift
                ;;
            --domain)
                DOMAIN="$2"
                shift 2
                ;;
            --ssl)
                WITH_SSL=true
                shift
                ;;
            --skip-deps)
                SKIP_DEPS=true
                shift
                ;;
            --dev)
                DEV_MODE=true
                shift
                ;;
            --help|-h)
                show_help
                ;;
            *)
                print_error "Opção desconhecida: $1"
                show_help
                ;;
        esac
    done
}

# ========================================
# Funções de Instalação
# ========================================

install_dependencies() {
    if [[ "$SKIP_DEPS" == true ]]; then
        print_info "Pulando instalação de dependências"
        return 0
    fi

    print_step "Instalando dependências do sistema..."
    
    case "$OS" in
        ubuntu|debian)
            apt-get update -qq
            apt-get install -y -qq \
                curl \
                wget \
                git \
                build-essential \
                nginx \
                sudo \
                ufw \
                certbot \
                python3-certbot-nginx
            ;;
        centos|rhel)
            yum update -y -q
            yum install -y -q \
                curl \
                wget \
                git \
                gcc \
                gcc-c++ \
                make \
                nginx \
                firewalld \
                certbot \
                python3-certbot-nginx
            ;;
    esac
    
    print_success "Dependências instaladas"
}

install_nodejs() {
    if command -v node &> /dev/null; then
        local current_version
        current_version=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
        if [[ "$current_version" -ge "$NODE_VERSION" ]]; then
            print_success "Node.js já instalado: $(node -v)"
            return 0
        fi
    fi

    print_step "Instalando Node.js $NODE_VERSION..."
    
    case "$OS" in
        ubuntu|debian)
            curl -fsSL "https://deb.nodesource.com/setup_${NODE_VERSION}.x" | bash -
            apt-get install -y -qq nodejs
            ;;
        centos|rhel)
            curl -fsSL "https://rpm.nodesource.com/setup_${NODE_VERSION}.x" | bash -
            yum install -y nodejs
            ;;
    esac
    
    print_success "Node.js instalado: $(node -v)"
    
    # Instalar PM2
    npm install -g pm2 --quiet 2>/dev/null
    print_success "PM2 instalado"
}

install_postgresql() {
    if [[ "$WITH_SUPABASE" == true ]]; then
        print_info "Usando Supabase, pulando PostgreSQL local"
        return 0
    fi

    if command -v psql &> /dev/null; then
        print_success "PostgreSQL já instalado"
        return 0
    fi

    print_step "Instalando PostgreSQL..."
    
    case "$OS" in
        ubuntu|debian)
            apt-get install -y -qq postgresql postgresql-contrib
            ;;
        centos|rhel)
            yum install -y postgresql-server postgresql-contrib
            postgresql-setup initdb
            ;;
    esac
    
    systemctl start postgresql
    systemctl enable postgresql
    
    print_success "PostgreSQL instalado"
}

create_user() {
    if id "$APP_USER" &>/dev/null; then
        print_success "Usuário $APP_USER já existe"
        return 0
    fi

    print_step "Criando usuário $APP_USER..."
    useradd -m -s /bin/bash "$APP_USER"
    usermod -aG sudo "$APP_USER" 2>/dev/null || usermod -aG wheel "$APP_USER" 2>/dev/null || true
    print_success "Usuário criado"
}

setup_database() {
    if [[ "$WITH_SUPABASE" == true ]]; then
        print_info "Usando Supabase - configuração manual necessária"
        return 0
    fi

    print_step "Configurando banco de dados local..."
    
    local DB_NAME="omniflow"
    local DB_USER="omniflow_admin"
    local DB_PASS
    DB_PASS=$(openssl rand -base64 32)
    
    sudo -u postgres psql << EOF
CREATE DATABASE $DB_NAME;
CREATE USER $DB_USER WITH ENCRYPTED PASSWORD '$DB_PASS';
GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;
\c $DB_NAME
GRANT ALL ON SCHEMA public TO $DB_USER;
EOF
    
    # Salvar credenciais
    cat > /tmp/db_config << EOF
DB_NAME=$DB_NAME
DB_USER=$DB_USER
DB_PASS=$DB_PASS
EOF
    chmod 600 /tmp/db_config
    
    print_success "Banco de dados configurado"
}

clone_repository() {
    print_step "Clonando repositório..."
    
    if [[ -d "$APP_DIR" ]]; then
        print_info "Diretório já existe, fazendo backup..."
        mv "$APP_DIR" "${APP_DIR}_backup_$(date +%Y%m%d_%H%M%S)"
    fi
    
    mkdir -p "$APP_DIR"
    
    echo ""
    echo -e "${YELLOW}Digite a URL do repositório Git:${NC}"
    
    local REPO_URL
    if ! read -r REPO_URL < /dev/tty 2>/dev/null; then
        read -r REPO_URL
    fi
    
    if [[ -z "$REPO_URL" ]]; then
        print_error "URL do repositório é obrigatória"
        exit 1
    fi
    
    git clone "$REPO_URL" "$APP_DIR"
    chown -R "$APP_USER:$APP_USER" "$APP_DIR"
    
    print_success "Repositório clonado"
}

install_app_dependencies() {
    print_step "Instalando dependências da aplicação..."
    
    cd "$APP_DIR" || exit 1
    sudo -u "$APP_USER" npm install --quiet
    
    print_success "Dependências instaladas"
}

configure_env() {
    print_step "Configurando variáveis de ambiente..."
    
    cd "$APP_DIR" || exit 1
    
    if [[ "$WITH_SUPABASE" == true ]]; then
        echo ""
        echo -e "${YELLOW}Configure suas credenciais do Supabase:${NC}"
        
        echo "Supabase URL:"
        local SUPABASE_URL
        if ! read -r SUPABASE_URL < /dev/tty 2>/dev/null; then
            read -r SUPABASE_URL
        fi
        
        echo "Supabase Publishable Key:"
        local SUPABASE_KEY
        if ! read -r SUPABASE_KEY < /dev/tty 2>/dev/null; then
            read -r SUPABASE_KEY
        fi
        
        echo "Supabase Project ID:"
        local SUPABASE_PROJECT_ID
        if ! read -r SUPABASE_PROJECT_ID < /dev/tty 2>/dev/null; then
            read -r SUPABASE_PROJECT_ID
        fi
        
        cat > .env << EOF
# Supabase Configuration
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID

# Application
NODE_ENV=production
VITE_APP_NAME=$APP_NAME
${DOMAIN:+VITE_APP_URL=https://$DOMAIN}
EOF
    else
        source /tmp/db_config 2>/dev/null || true
        local JWT_SECRET
        JWT_SECRET=$(openssl rand -base64 64)
        
        cat > .env << EOF
# Database Configuration (Local PostgreSQL)
DATABASE_URL=postgresql://${DB_USER:-omniflow_admin}:${DB_PASS:-password}@localhost:5432/${DB_NAME:-omniflow}

# JWT Configuration
JWT_SECRET=$JWT_SECRET
JWT_EXPIRATION=7d

# Application
NODE_ENV=production
VITE_APP_NAME=$APP_NAME
${DOMAIN:+VITE_APP_URL=https://$DOMAIN}
API_URL=http://localhost:3000
EOF
    fi
    
    chown "$APP_USER:$APP_USER" .env
    chmod 600 .env
    
    print_success "Arquivo .env configurado"
}

build_app() {
    print_step "Compilando aplicação..."
    
    cd "$APP_DIR" || exit 1
    sudo -u "$APP_USER" npm run build
    
    print_success "Aplicação compilada"
}

configure_pm2() {
    print_step "Configurando PM2..."
    
    cd "$APP_DIR" || exit 1
    
    cat > ecosystem.config.js << EOF
module.exports = {
  apps: [{
    name: '$APP_NAME',
    script: 'npm',
    args: 'start',
    cwd: '$APP_DIR',
    instances: 'max',
    exec_mode: 'cluster',
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production'
    }
  }]
}
EOF
    
    chown "$APP_USER:$APP_USER" ecosystem.config.js
    
    sudo -u "$APP_USER" pm2 start ecosystem.config.js
    sudo -u "$APP_USER" pm2 save
    
    pm2 startup systemd -u "$APP_USER" --hp "/home/$APP_USER" 2>/dev/null || true
    
    print_success "PM2 configurado"
}

configure_nginx() {
    print_step "Configurando Nginx..."
    
    local SERVER_NAME="${DOMAIN:-_}"
    
    cat > /etc/nginx/sites-available/omniflow << EOF
server {
    listen 80;
    server_name $SERVER_NAME;
    
    root $APP_DIR/dist;
    index index.html;
    
    location / {
        try_files \$uri \$uri/ /index.html;
    }
    
    location /api {
        proxy_pass http://localhost:3000;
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
    
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml;
}
EOF
    
    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/ 2>/dev/null || true
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    nginx -t && systemctl restart nginx
    
    print_success "Nginx configurado"
}

configure_ssl() {
    if [[ "$WITH_SSL" != true ]] || [[ -z "$DOMAIN" ]] || [[ "$DOMAIN" == "_" ]]; then
        print_info "SSL não configurado (domínio não especificado)"
        return 0
    fi
    
    print_step "Configurando SSL com Let's Encrypt..."
    
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email || {
        print_error "Falha ao configurar SSL. Configure manualmente depois."
        return 1
    }
    
    systemctl enable certbot.timer 2>/dev/null || true
    
    print_success "SSL configurado para $DOMAIN"
}

configure_firewall() {
    print_step "Configurando firewall..."
    
    if command -v ufw &> /dev/null; then
        ufw --force enable 2>/dev/null || true
        ufw allow 22/tcp
        ufw allow 80/tcp
        ufw allow 443/tcp
    elif command -v firewall-cmd &> /dev/null; then
        systemctl start firewalld 2>/dev/null || true
        firewall-cmd --permanent --add-service=ssh
        firewall-cmd --permanent --add-service=http
        firewall-cmd --permanent --add-service=https
        firewall-cmd --reload
    fi
    
    print_success "Firewall configurado"
}

setup_backup() {
    print_step "Configurando sistema de backup..."
    
    local BACKUP_SCRIPT="$APP_DIR/scripts/daily-backup.sh"
    
    mkdir -p "$APP_DIR/scripts"
    
    cat > "$BACKUP_SCRIPT" << 'EOF'
#!/bin/bash
BACKUP_DIR="/opt/omniflow-backups"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"
cd /opt/omniflow
tar -czf "$BACKUP_DIR/omniflow_$DATE.tar.gz" --exclude='node_modules' --exclude='.git' .
find "$BACKUP_DIR" -name "*.tar.gz" -mtime +7 -delete
EOF
    
    chmod +x "$BACKUP_SCRIPT"
    chown "$APP_USER:$APP_USER" "$BACKUP_SCRIPT"
    
    (crontab -u "$APP_USER" -l 2>/dev/null | grep -v "daily-backup.sh"; echo "0 2 * * * $BACKUP_SCRIPT") | crontab -u "$APP_USER" -
    
    print_success "Backups automáticos configurados (diariamente às 2h)"
}

print_summary() {
    local IP_ADDRESS
    IP_ADDRESS=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")
    
    echo ""
    echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
    echo -e "${GREEN}        Instalação Concluída com Sucesso!${NC}"
    echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
    echo ""
    
    if [[ -n "$DOMAIN" ]] && [[ "$DOMAIN" != "_" ]]; then
        if [[ "$WITH_SSL" == true ]]; then
            echo -e "  🌐 URL: ${BLUE}https://$DOMAIN${NC}"
        else
            echo -e "  🌐 URL: ${BLUE}http://$DOMAIN${NC}"
        fi
    else
        echo -e "  🌐 URL: ${BLUE}http://$IP_ADDRESS${NC}"
    fi
    
    echo ""
    echo -e "  📁 Diretório: ${YELLOW}$APP_DIR${NC}"
    echo -e "  👤 Usuário: ${YELLOW}$APP_USER${NC}"
    
    if [[ "$WITH_SUPABASE" != true ]]; then
        echo -e "  🗄️  Banco: ${YELLOW}PostgreSQL local${NC}"
    fi
    
    echo ""
    echo -e "${YELLOW}Comandos Úteis:${NC}"
    echo "  pm2 list              - Listar processos"
    echo "  pm2 logs $APP_NAME    - Ver logs"
    echo "  pm2 restart $APP_NAME - Reiniciar app"
    echo "  pm2 monit             - Monitorar recursos"
    echo ""
    
    if [[ "$WITH_SUPABASE" == true ]] && [[ -z "$SUPABASE_URL" ]]; then
        echo -e "${YELLOW}⚠️  Próximos Passos:${NC}"
        echo "  1. Configure as variáveis do Supabase em $APP_DIR/.env"
        echo "  2. Execute: cd $APP_DIR && pm2 restart $APP_NAME"
        echo ""
    fi
}

# ========================================
# Main
# ========================================

main() {
    print_header
    
    # Verificações
    check_root
    check_os
    
    # Instalação
    install_dependencies
    install_nodejs
    install_postgresql
    create_user
    setup_database
    clone_repository
    install_app_dependencies
    configure_env
    build_app
    configure_pm2
    configure_nginx
    configure_ssl
    configure_firewall
    setup_backup
    
    # Sumário
    print_summary
}

# Parse argumentos
parse_args "$@"

# Executar
main
