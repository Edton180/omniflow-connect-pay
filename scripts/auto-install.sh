#!/bin/bash

#######################################################################################
# OmniFlow - Script de Instalação Automática v2.0
# Instalador completo para VPS, cPanel, localhost e VirtualBox
# Suporte: Ubuntu, Debian, CentOS, RHEL, Fedora, AlmaLinux, Rocky Linux
#######################################################################################

set -e

# Configuração
VERSION="2.0.0"
MIN_RAM_MB=1024
MIN_DISK_GB=10
MIN_CPU_CORES=1
APP_DIR="/opt/omniflow"
LOG_FILE="/var/log/omniflow-install.log"
BACKUP_DIR="/backups/omniflow"

# Cores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
CYAN='\033[0;36m'
NC='\033[0m'

# Funções de logging
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$LOG_FILE"
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
    log "SUCCESS: $1"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
    log "ERROR: $1"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
    log "WARNING: $1"
}

print_info() {
    echo -e "${BLUE}ℹ $1${NC}"
    log "INFO: $1"
}

print_step() {
    echo -e "${CYAN}▶ $1${NC}"
    log "STEP: $1"
}

# Banner
show_banner() {
    clear
    echo -e "${BLUE}"
    cat << "EOF"
   ____                  _ ______ _                 
  / __ \                (_)  ____| |                
 | |  | |_ __ ___  _ __  _| |__  | | _____      __ 
 | |  | | '_ ` _ \| '_ \| |  __| | |/ _ \ \ /\ / / 
 | |__| | | | | | | | | | | |    | | (_) \ V  V /  
  \____/|_| |_| |_|_| |_|_|_|    |_|\___/ \_/\_/   
                                                    
          Instalador Automático v2.0
EOF
    echo -e "${NC}"
    echo -e "${MAGENTA}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo ""
}

# Tratamento de erros e rollback
ROLLBACK_ACTIONS=()

rollback() {
    print_error "Erro detectado. Iniciando rollback..."
    
    for action in "${ROLLBACK_ACTIONS[@]}"; do
        print_info "Revertendo: $action"
        eval "$action" 2>/dev/null || true
    done
    
    print_warning "Rollback concluído. Verifique o log: $LOG_FILE"
    exit 1
}

trap rollback ERR

add_rollback() {
    ROLLBACK_ACTIONS+=("$1")
}

# Verificações do sistema
check_root() {
    if [ "$EUID" -ne 0 ]; then 
        print_error "Por favor, execute como root (use sudo)"
        exit 1
    fi
}

check_os() {
    if [ -f /etc/os-release ]; then
        . /etc/os-release
        OS=$ID
        VERSION=$VERSION_ID
        PRETTY_NAME=$PRETTY_NAME
    elif [ -f /etc/redhat-release ]; then
        OS="centos"
        VERSION=$(cat /etc/redhat-release | grep -oE '[0-9]+' | head -1)
    else
        print_error "Sistema operacional não suportado"
        exit 1
    fi
    
    # Verificar se é um SO suportado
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
    local total_ram_kb=$(grep MemTotal /proc/meminfo | awk '{print $2}')
    local total_ram_mb=$((total_ram_kb / 1024))
    
    if [ "$total_ram_mb" -lt "$MIN_RAM_MB" ]; then
        print_error "RAM insuficiente: ${total_ram_mb}MB (mínimo: ${MIN_RAM_MB}MB)"
        return 1
    fi
    
    print_success "RAM: ${total_ram_mb}MB ✓"
}

check_disk() {
    local available_gb=$(df -BG / | awk 'NR==2 {print $4}' | sed 's/G//')
    
    if [ "$available_gb" -lt "$MIN_DISK_GB" ]; then
        print_error "Espaço em disco insuficiente: ${available_gb}GB (mínimo: ${MIN_DISK_GB}GB)"
        return 1
    fi
    
    print_success "Disco disponível: ${available_gb}GB ✓"
}

check_cpu() {
    local cpu_cores=$(nproc)
    
    if [ "$cpu_cores" -lt "$MIN_CPU_CORES" ]; then
        print_error "CPUs insuficientes: $cpu_cores (mínimo: $MIN_CPU_CORES)"
        return 1
    fi
    
    print_success "CPU cores: $cpu_cores ✓"
}

check_network() {
    if ! ping -c 1 google.com &> /dev/null; then
        if ! ping -c 1 8.8.8.8 &> /dev/null; then
            print_error "Sem conexão com a internet"
            return 1
        fi
    fi
    
    print_success "Conexão com internet ✓"
}

check_ports() {
    local ports_in_use=""
    
    for port in 80 443; do
        if ss -tlnp | grep -q ":$port "; then
            ports_in_use="$ports_in_use $port"
        fi
    done
    
    if [ -n "$ports_in_use" ]; then
        print_warning "Portas em uso:$ports_in_use"
        read -p "Deseja continuar mesmo assim? (s/N): " continue_choice
        if [ "$continue_choice" != "s" ] && [ "$continue_choice" != "S" ]; then
            exit 1
        fi
    else
        print_success "Portas 80 e 443 disponíveis ✓"
    fi
}

run_system_checks() {
    print_step "Verificando requisitos do sistema..."
    echo ""
    
    check_os
    check_ram
    check_disk
    check_cpu
    check_network
    check_ports
    
    echo ""
    print_success "Todas as verificações passaram!"
    echo ""
}

# Instalação de dependências por distro
install_dependencies() {
    print_step "Instalando dependências do sistema..."
    
    case $OS in
        ubuntu|debian)
            apt-get update -qq
            apt-get install -y -qq curl wget git software-properties-common \
                ca-certificates apt-transport-https gnupg lsb-release \
                openssl jq unzip htop
            ;;
        centos|rhel|almalinux|rocky)
            if [ "$VERSION" -ge 8 ]; then
                dnf install -y curl wget git ca-certificates gnupg2 \
                    openssl jq unzip htop
            else
                yum install -y curl wget git ca-certificates gnupg2 \
                    openssl jq unzip htop
            fi
            ;;
        fedora)
            dnf install -y curl wget git ca-certificates gnupg2 \
                openssl jq unzip htop
            ;;
    esac
    
    print_success "Dependências instaladas"
}

# Instalar Docker
install_docker() {
    print_step "Instalando Docker..."
    
    if command -v docker &> /dev/null; then
        local docker_version=$(docker --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
        print_warning "Docker já instalado: v$docker_version"
        
        # Verificar se está rodando
        if ! systemctl is-active --quiet docker; then
            systemctl start docker
            systemctl enable docker
        fi
        return
    fi
    
    # Instalar Docker
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    sh /tmp/get-docker.sh
    rm /tmp/get-docker.sh
    
    systemctl start docker
    systemctl enable docker
    
    add_rollback "systemctl stop docker"
    
    # Instalar Docker Compose
    if ! command -v docker-compose &> /dev/null; then
        local compose_version=$(curl -s https://api.github.com/repos/docker/compose/releases/latest | jq -r '.tag_name')
        curl -L "https://github.com/docker/compose/releases/download/${compose_version}/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
        chmod +x /usr/local/bin/docker-compose
    fi
    
    print_success "Docker instalado: $(docker --version)"
}

# Instalar Node.js
install_nodejs() {
    print_step "Instalando Node.js 18..."
    
    if command -v node &> /dev/null; then
        local node_version=$(node -v)
        print_warning "Node.js já instalado: $node_version"
        return
    fi
    
    case $OS in
        ubuntu|debian)
            curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
            apt-get install -y nodejs
            ;;
        centos|rhel|almalinux|rocky|fedora)
            curl -fsSL https://rpm.nodesource.com/setup_18.x | bash -
            if [ "$OS" = "fedora" ] || [ "$VERSION" -ge 8 ]; then
                dnf install -y nodejs
            else
                yum install -y nodejs
            fi
            ;;
    esac
    
    # Instalar PM2 globalmente
    npm install -g pm2
    
    print_success "Node.js instalado: $(node -v)"
}

# Configurar firewall
configure_firewall() {
    print_step "Configurando firewall..."
    
    if command -v ufw &> /dev/null; then
        ufw allow 22/tcp comment 'SSH'
        ufw allow 80/tcp comment 'HTTP'
        ufw allow 443/tcp comment 'HTTPS'
        ufw --force enable
        print_success "UFW configurado"
    elif command -v firewall-cmd &> /dev/null; then
        firewall-cmd --permanent --add-service=ssh
        firewall-cmd --permanent --add-service=http
        firewall-cmd --permanent --add-service=https
        firewall-cmd --reload
        print_success "Firewalld configurado"
    else
        print_warning "Nenhum firewall detectado"
    fi
}

# Instalar e configurar Nginx
install_nginx() {
    print_step "Instalando Nginx..."
    
    case $OS in
        ubuntu|debian)
            apt-get install -y nginx
            ;;
        centos|rhel|almalinux|rocky|fedora)
            if [ "$OS" = "fedora" ] || [ "$VERSION" -ge 8 ]; then
                dnf install -y nginx
            else
                yum install -y nginx
            fi
            ;;
    esac
    
    systemctl start nginx
    systemctl enable nginx
    
    add_rollback "systemctl stop nginx"
    
    print_success "Nginx instalado"
}

# Configurar Nginx para o app
configure_nginx() {
    local domain=$1
    local app_dir=$2
    
    print_step "Configurando Nginx para $domain..."
    
    # Criar configuração
    cat > /etc/nginx/sites-available/omniflow << EOF
# OmniFlow Nginx Configuration
# Generated by auto-install.sh v$VERSION

# Rate limiting zones
limit_req_zone \$binary_remote_addr zone=api:10m rate=10r/s;
limit_req_zone \$binary_remote_addr zone=login:10m rate=5r/m;
limit_req_zone \$binary_remote_addr zone=general:10m rate=30r/s;
limit_conn_zone \$binary_remote_addr zone=conn_limit:10m;

server {
    listen 80;
    server_name $domain www.$domain;

    # Let's Encrypt challenge
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    # Redirect HTTP to HTTPS (após SSL instalado)
    # location / {
    #     return 301 https://\$server_name\$request_uri;
    # }

    root $app_dir/dist;
    index index.html;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript image/svg+xml;

    # Connection limits
    limit_conn conn_limit 20;

    # Static files with cache
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2|ttf|eot|webp)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
        limit_req zone=general burst=50 nodelay;
    }

    # API endpoints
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
        proxy_cache_bypass \$http_upgrade;
    }

    # Auth endpoints (stricter rate limit)
    location /api/auth/ {
        limit_req zone=login burst=5 nodelay;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    # React Router - SPA fallback
    location / {
        limit_req zone=general burst=30 nodelay;
        try_files \$uri \$uri/ /index.html;
    }

    # Health check
    location /health {
        access_log off;
        return 200 'OK';
        add_header Content-Type text/plain;
    }

    # Security: block sensitive files
    location ~ /\. {
        deny all;
    }
    
    location ~ \.(env|git|gitignore|md|lock|log)$ {
        deny all;
    }
}
EOF

    # Criar diretório para sites se não existir (CentOS/RHEL)
    if [ ! -d /etc/nginx/sites-available ]; then
        mkdir -p /etc/nginx/sites-available
        mkdir -p /etc/nginx/sites-enabled
        
        # Adicionar include no nginx.conf se necessário
        if ! grep -q "sites-enabled" /etc/nginx/nginx.conf; then
            sed -i '/http {/a \    include /etc/nginx/sites-enabled/*.conf;' /etc/nginx/nginx.conf
        fi
    fi

    # Criar link simbólico
    ln -sf /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/omniflow
    
    # Remover default se existir
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    # Testar configuração
    nginx -t
    systemctl reload nginx
    
    print_success "Nginx configurado para $domain"
}

# Instalar SSL com Let's Encrypt
install_ssl() {
    local domain=$1
    local email=$2
    
    print_step "Instalando SSL (Let's Encrypt)..."
    
    # Instalar Certbot
    case $OS in
        ubuntu|debian)
            apt-get install -y certbot python3-certbot-nginx
            ;;
        centos|rhel|almalinux|rocky)
            if [ "$VERSION" -ge 8 ]; then
                dnf install -y certbot python3-certbot-nginx
            else
                yum install -y certbot python3-certbot-nginx
            fi
            ;;
        fedora)
            dnf install -y certbot python3-certbot-nginx
            ;;
    esac
    
    # Criar diretório para challenge
    mkdir -p /var/www/certbot
    
    # Obter certificado
    if certbot --nginx -d "$domain" -d "www.$domain" \
        --non-interactive --agree-tos --email "$email" \
        --redirect --hsts --staple-ocsp; then
        
        print_success "SSL instalado com sucesso!"
        
        # Configurar renovação automática
        if ! crontab -l 2>/dev/null | grep -q "certbot renew"; then
            (crontab -l 2>/dev/null; echo "0 3 * * * /usr/bin/certbot renew --quiet --post-hook 'systemctl reload nginx'") | crontab -
            print_success "Renovação automática configurada"
        fi
    else
        print_warning "Não foi possível obter certificado SSL"
        print_info "Você pode configurar manualmente depois com: certbot --nginx -d $domain"
    fi
}

# Clonar e configurar o projeto
setup_project() {
    local repo_url=$1
    local supabase_url=$2
    local supabase_key=$3
    local supabase_project_id=$4
    
    print_step "Configurando projeto..."
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR"
    
    add_rollback "rm -rf $APP_DIR"
    
    # Clonar ou atualizar repositório
    if [ -d ".git" ]; then
        print_info "Atualizando repositório existente..."
        git fetch --all
        git reset --hard origin/main || git reset --hard origin/master
    else
        print_info "Clonando repositório..."
        git clone "$repo_url" .
    fi
    
    # Criar arquivo .env
    cat > .env << EOF
# OmniFlow Environment Configuration
# Generated by auto-install.sh v$VERSION
# Date: $(date '+%Y-%m-%d %H:%M:%S')

VITE_SUPABASE_URL=$supabase_url
VITE_SUPABASE_PUBLISHABLE_KEY=$supabase_key
VITE_SUPABASE_PROJECT_ID=$supabase_project_id

# Production settings
NODE_ENV=production
EOF
    
    chmod 600 .env
    
    # Instalar dependências
    print_info "Instalando dependências do projeto..."
    npm ci --production=false
    
    # Build do projeto
    print_info "Compilando projeto..."
    npm run build
    
    print_success "Projeto configurado"
}

# Criar scripts de manutenção
create_maintenance_scripts() {
    print_step "Criando scripts de manutenção..."
    
    # Script de backup
    cat > /usr/local/bin/omniflow-backup.sh << 'EOF'
#!/bin/bash
# OmniFlow Backup Script

BACKUP_DIR="/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
RETENTION_DAYS=30

mkdir -p "$BACKUP_DIR"

echo "[$DATE] Starting backup..."

# Backup application
if [ -d "/opt/omniflow" ]; then
    tar czf "$BACKUP_DIR/omniflow_app_$DATE.tar.gz" \
        --exclude='node_modules' \
        --exclude='dist' \
        /opt/omniflow
    echo "  ✓ Application backed up"
fi

# Backup Nginx config
if [ -f "/etc/nginx/sites-available/omniflow" ]; then
    cp /etc/nginx/sites-available/omniflow "$BACKUP_DIR/nginx_$DATE.conf"
    echo "  ✓ Nginx config backed up"
fi

# Clean old backups
find "$BACKUP_DIR" -name "*.tar.gz" -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -name "*.conf" -mtime +$RETENTION_DAYS -delete

echo "[$DATE] Backup completed!"
EOF
    chmod +x /usr/local/bin/omniflow-backup.sh
    
    # Script de atualização
    cat > /usr/local/bin/omniflow-update.sh << 'EOF'
#!/bin/bash
# OmniFlow Update Script

set -e

APP_DIR="/opt/omniflow"

echo "Iniciando atualização do OmniFlow..."

# Backup antes de atualizar
echo "Criando backup..."
/usr/local/bin/omniflow-backup.sh

cd "$APP_DIR"

# Atualizar código
echo "Baixando atualizações..."
git fetch --all
git reset --hard origin/main || git reset --hard origin/master

# Atualizar dependências
echo "Atualizando dependências..."
npm ci --production=false

# Build
echo "Compilando..."
npm run build

# Reiniciar serviço
echo "Reiniciando serviços..."
pm2 restart omniflow 2>/dev/null || true
systemctl reload nginx

echo "✓ Atualização concluída!"
EOF
    chmod +x /usr/local/bin/omniflow-update.sh
    
    # Script de health check
    cat > /usr/local/bin/omniflow-health.sh << 'EOF'
#!/bin/bash
# OmniFlow Health Check

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

ERRORS=0

echo "========================================="
echo "OmniFlow Health Check"
echo "========================================="
echo ""

# Check Nginx
echo -n "Nginx: "
if systemctl is-active --quiet nginx; then
    echo -e "${GREEN}OK${NC}"
else
    echo -e "${RED}FAIL${NC}"
    ((ERRORS++))
fi

# Check HTTP response
echo -n "HTTP (80): "
if curl -s -o /dev/null -w "%{http_code}" http://localhost/ | grep -qE "200|301|302"; then
    echo -e "${GREEN}OK${NC}"
else
    echo -e "${RED}FAIL${NC}"
    ((ERRORS++))
fi

# Check HTTPS (if configured)
echo -n "HTTPS (443): "
if curl -s -o /dev/null -w "%{http_code}" https://localhost/ 2>/dev/null | grep -qE "200|301|302"; then
    echo -e "${GREEN}OK${NC}"
elif [ ! -f /etc/letsencrypt/live/*/fullchain.pem ]; then
    echo -e "${YELLOW}NOT CONFIGURED${NC}"
else
    echo -e "${RED}FAIL${NC}"
    ((ERRORS++))
fi

# Check SSL certificate
echo -n "SSL Certificate: "
if [ -f /etc/letsencrypt/live/*/fullchain.pem ]; then
    EXPIRY=$(openssl x509 -enddate -noout -in /etc/letsencrypt/live/*/fullchain.pem 2>/dev/null | cut -d= -f2)
    echo -e "${GREEN}Valid until: $EXPIRY${NC}"
else
    echo -e "${YELLOW}NOT CONFIGURED${NC}"
fi

# Check disk space
echo -n "Disk Space: "
DISK_USAGE=$(df -h / | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$DISK_USAGE" -lt 80 ]; then
    echo -e "${GREEN}${DISK_USAGE}%${NC}"
elif [ "$DISK_USAGE" -lt 90 ]; then
    echo -e "${YELLOW}${DISK_USAGE}% (warning)${NC}"
else
    echo -e "${RED}${DISK_USAGE}% (critical)${NC}"
    ((ERRORS++))
fi

# Check memory
echo -n "Memory: "
MEM_USAGE=$(free | grep Mem | awk '{print int($3/$2 * 100)}')
if [ "$MEM_USAGE" -lt 80 ]; then
    echo -e "${GREEN}${MEM_USAGE}%${NC}"
elif [ "$MEM_USAGE" -lt 90 ]; then
    echo -e "${YELLOW}${MEM_USAGE}% (warning)${NC}"
else
    echo -e "${RED}${MEM_USAGE}% (critical)${NC}"
    ((ERRORS++))
fi

# Check firewall
echo -n "Firewall: "
if command -v ufw &> /dev/null && ufw status | grep -q "active"; then
    echo -e "${GREEN}UFW Active${NC}"
elif command -v firewall-cmd &> /dev/null && firewall-cmd --state 2>/dev/null | grep -q "running"; then
    echo -e "${GREEN}Firewalld Active${NC}"
else
    echo -e "${YELLOW}NOT DETECTED${NC}"
fi

echo ""
echo "========================================="
if [ $ERRORS -eq 0 ]; then
    echo -e "${GREEN}All checks passed!${NC}"
    exit 0
else
    echo -e "${RED}$ERRORS check(s) failed${NC}"
    exit 1
fi
EOF
    chmod +x /usr/local/bin/omniflow-health.sh
    
    # Configurar cron para backup diário
    if ! crontab -l 2>/dev/null | grep -q "omniflow-backup"; then
        (crontab -l 2>/dev/null; echo "0 3 * * * /usr/local/bin/omniflow-backup.sh >> /var/log/omniflow-backup.log 2>&1") | crontab -
    fi
    
    print_success "Scripts de manutenção criados"
}

# Exibir resumo da instalação
show_summary() {
    local domain=$1
    local has_ssl=$2
    
    echo ""
    echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
    echo -e "${GREEN}  ✓ Instalação do OmniFlow concluída com sucesso!${NC}"
    echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
    echo ""
    
    if [ "$has_ssl" = "true" ]; then
        echo -e "  ${CYAN}URL:${NC} https://$domain"
    else
        echo -e "  ${CYAN}URL:${NC} http://$domain"
    fi
    
    echo ""
    echo -e "  ${CYAN}Diretório:${NC} $APP_DIR"
    echo -e "  ${CYAN}Logs:${NC} $LOG_FILE"
    echo ""
    echo -e "  ${MAGENTA}Comandos úteis:${NC}"
    echo "    omniflow-health.sh   - Verificar saúde do sistema"
    echo "    omniflow-backup.sh   - Executar backup manual"
    echo "    omniflow-update.sh   - Atualizar o sistema"
    echo ""
    echo -e "  ${MAGENTA}Próximos passos:${NC}"
    echo "    1. Acesse o sistema e crie sua conta"
    echo "    2. O primeiro usuário será Super Admin"
    echo "    3. Configure a landing page e branding"
    echo "    4. Crie planos e configure gateways de pagamento"
    echo "    5. Crie tenants e configure canais"
    echo ""
    echo -e "  ${CYAN}Documentação:${NC} https://github.com/seu-usuario/omniflow"
    echo ""
}

# Menu de instalação
show_menu() {
    echo ""
    echo -e "${CYAN}Escolha o tipo de instalação:${NC}"
    echo ""
    echo "  1) VPS/Servidor - Instalação completa com Docker, Nginx e SSL"
    echo "  2) cPanel        - Instruções para hospedagem cPanel"
    echo "  3) Localhost     - Desenvolvimento local"
    echo "  4) VirtualBox    - Instalação em VM de teste"
    echo "  5) Sair"
    echo ""
    read -p "Digite sua escolha [1-5]: " choice
}

# Instalação em VPS
install_vps() {
    print_info "Iniciando instalação em VPS..."
    echo ""
    
    # Verificações do sistema
    run_system_checks
    
    # Coletar informações
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}  Configuração do OmniFlow${NC}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo ""
    
    read -p "URL do repositório Git: " REPO_URL
    read -p "Seu domínio (ex: omniflow.com.br): " DOMAIN
    read -p "Seu email (para SSL): " EMAIL
    read -p "URL do Supabase: " SUPABASE_URL
    read -p "Chave pública do Supabase: " SUPABASE_KEY
    read -p "ID do projeto Supabase: " SUPABASE_PROJECT_ID
    
    echo ""
    read -p "Instalar SSL automático? (S/n): " INSTALL_SSL
    INSTALL_SSL=${INSTALL_SSL:-S}
    
    echo ""
    print_step "Iniciando instalação..."
    echo ""
    
    # Instalação
    install_dependencies
    install_docker
    install_nodejs
    install_nginx
    
    # Configurar projeto
    setup_project "$REPO_URL" "$SUPABASE_URL" "$SUPABASE_KEY" "$SUPABASE_PROJECT_ID"
    
    # Configurar Nginx
    configure_nginx "$DOMAIN" "$APP_DIR"
    
    # SSL
    HAS_SSL="false"
    if [ "$INSTALL_SSL" = "S" ] || [ "$INSTALL_SSL" = "s" ]; then
        install_ssl "$DOMAIN" "$EMAIL"
        HAS_SSL="true"
    fi
    
    # Firewall
    configure_firewall
    
    # Scripts de manutenção
    create_maintenance_scripts
    
    # Resumo
    show_summary "$DOMAIN" "$HAS_SSL"
}

# Instalação em cPanel
install_cpanel() {
    print_info "Instruções para instalação em cPanel:"
    echo ""
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}  Instalação em cPanel${NC}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo ""
    echo "1. Clone o repositório localmente:"
    echo "   git clone <url-do-repositorio>"
    echo ""
    echo "2. Configure o arquivo .env com suas credenciais Supabase"
    echo ""
    echo "3. Faça o build do projeto:"
    echo "   npm install && npm run build"
    echo ""
    echo "4. No cPanel, navegue até File Manager"
    echo ""
    echo "5. Faça upload da pasta 'dist' para public_html"
    echo ""
    echo "6. Crie um arquivo .htaccess em public_html com:"
    echo ""
    cat << 'EOF'
RewriteEngine On
RewriteBase /
RewriteRule ^index\.html$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]

# Security headers
<IfModule mod_headers.c>
    Header set X-Frame-Options "SAMEORIGIN"
    Header set X-Content-Type-Options "nosniff"
    Header set X-XSS-Protection "1; mode=block"
</IfModule>

# Gzip compression
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/plain
    AddOutputFilterByType DEFLATE text/html
    AddOutputFilterByType DEFLATE text/css
    AddOutputFilterByType DEFLATE application/javascript
    AddOutputFilterByType DEFLATE application/json
</IfModule>

# Cache static files
<IfModule mod_expires.c>
    ExpiresActive On
    ExpiresByType image/jpg "access plus 1 year"
    ExpiresByType image/jpeg "access plus 1 year"
    ExpiresByType image/gif "access plus 1 year"
    ExpiresByType image/png "access plus 1 year"
    ExpiresByType image/svg+xml "access plus 1 year"
    ExpiresByType text/css "access plus 1 month"
    ExpiresByType application/javascript "access plus 1 month"
</IfModule>
EOF
    echo ""
    echo "7. Configure SSL no cPanel (Let's Encrypt ou seu certificado)"
    echo ""
    print_info "Pressione ENTER para voltar ao menu..."
    read
}

# Instalação Localhost
install_localhost() {
    print_info "Instalação para desenvolvimento local..."
    echo ""
    
    # Verificar Node.js
    if ! command -v node &> /dev/null; then
        print_error "Node.js não encontrado. Instale Node.js 18+ primeiro."
        echo "  Download: https://nodejs.org/"
        exit 1
    fi
    
    print_success "Node.js encontrado: $(node -v)"
    
    # Coletar informações
    read -p "Caminho de instalação (padrão: ./omniflow): " INSTALL_PATH
    INSTALL_PATH=${INSTALL_PATH:-./omniflow}
    
    read -p "URL do repositório Git: " REPO_URL
    read -p "URL do Supabase: " SUPABASE_URL
    read -p "Chave pública do Supabase: " SUPABASE_KEY
    read -p "ID do projeto Supabase: " SUPABASE_PROJECT_ID
    
    mkdir -p "$INSTALL_PATH"
    cd "$INSTALL_PATH"
    
    # Clonar
    if [ -d ".git" ]; then
        git pull
    else
        git clone "$REPO_URL" .
    fi
    
    # Configurar .env
    cat > .env << EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
EOF
    
    # Instalar dependências
    print_info "Instalando dependências..."
    npm install
    
    print_success "Instalação concluída!"
    echo ""
    echo -e "${CYAN}Para iniciar o servidor de desenvolvimento:${NC}"
    echo "  cd $INSTALL_PATH"
    echo "  npm run dev"
    echo ""
}

# Instalação VirtualBox
install_virtualbox() {
    print_info "Instalação em VirtualBox..."
    print_info "Esta instalação é similar à VPS, otimizada para VM de teste"
    echo ""
    
    install_vps
}

# Menu principal
main() {
    show_banner
    
    # Inicializar log
    mkdir -p "$(dirname $LOG_FILE)"
    echo "[$VERSION] Installation started at $(date)" > "$LOG_FILE"
    
    check_root
    show_menu
    
    case $choice in
        1)
            install_vps
            ;;
        2)
            install_cpanel
            ;;
        3)
            install_localhost
            ;;
        4)
            install_virtualbox
            ;;
        5)
            print_info "Saindo..."
            exit 0
            ;;
        *)
            print_error "Opção inválida"
            exit 1
            ;;
    esac
}

# Executar
main
