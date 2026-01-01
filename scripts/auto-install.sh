#!/bin/bash

#######################################################################################
# OmniFlow - Script de Instalação Automática v3.0
# Instalador profissional completo para:
# - VPS/Servidor com Docker, Nginx, SSL e Portainer
# - Portainer Standalone
# - Docker Compose
# - cPanel
# - Localhost
# - VirtualBox
#
# Suporte: Ubuntu, Debian, CentOS, RHEL, Fedora, AlmaLinux, Rocky Linux
# 
# Uso: curl -fsSL https://raw.githubusercontent.com/seu-usuario/omniflow/main/scripts/auto-install.sh | sudo bash
#######################################################################################

# Desabilitar exit on error para permitir tratamento manual
set +e

# Configuração
readonly VERSION="3.0.0"
readonly MIN_RAM_MB=1024
readonly MIN_DISK_GB=10
readonly MIN_CPU_CORES=1
readonly APP_DIR="/opt/omniflow"
readonly LOG_FILE="/var/log/omniflow-install.log"
readonly BACKUP_DIR="/backups/omniflow"
readonly PORTAINER_PORT=9443

# Cores para output
readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly MAGENTA='\033[0;35m'
readonly CYAN='\033[0;36m'
readonly WHITE='\033[1;37m'
readonly NC='\033[0m' # No Color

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
INSTALL_SSL=false
INSTALL_PORTAINER=false
HAS_SSL=false
CHOICE=""

# Funções de logging
log() {
    local msg="[$(date '+%Y-%m-%d %H:%M:%S')] $1"
    echo "$msg" >> "$LOG_FILE" 2>/dev/null || true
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

# Banner ASCII Art
show_banner() {
    clear
    echo -e "${BLUE}"
    cat << 'BANNER'
   ╔═══════════════════════════════════════════════════════════════╗
   ║                                                               ║
   ║    ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗   ║
   ║   ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗  ║
   ║   ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║  ║
   ║   ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║  ║
   ║   ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝  ║
   ║    ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝   ║
   ║                                                               ║
   ║            Instalador Automático v3.0                         ║
   ║                                                               ║
   ╚═══════════════════════════════════════════════════════════════╝
BANNER
    echo -e "${NC}"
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
}

add_rollback() {
    ROLLBACK_ACTIONS+=("$1")
}

# Verificação de root
check_root() {
    if [ "$EUID" -ne 0 ]; then 
        print_error "Por favor, execute como root (use sudo)"
        echo ""
        echo "Uso correto:"
        echo "  sudo bash $0"
        echo "  ou"
        echo "  sudo ./auto-install.sh"
        exit 1
    fi
}

# Detectar sistema operacional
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

# Verificação de RAM
check_ram() {
    local total_ram_kb
    total_ram_kb=$(grep MemTotal /proc/meminfo | awk '{print $2}')
    local total_ram_mb=$((total_ram_kb / 1024))
    
    if [ "$total_ram_mb" -lt "$MIN_RAM_MB" ]; then
        print_error "RAM insuficiente: ${total_ram_mb}MB (mínimo: ${MIN_RAM_MB}MB)"
        return 1
    fi
    
    print_success "RAM: ${total_ram_mb}MB"
    return 0
}

# Verificação de disco
check_disk() {
    local available_gb
    available_gb=$(df -BG / | awk 'NR==2 {print $4}' | sed 's/G//')
    
    if [ "$available_gb" -lt "$MIN_DISK_GB" ]; then
        print_error "Espaço em disco insuficiente: ${available_gb}GB (mínimo: ${MIN_DISK_GB}GB)"
        return 1
    fi
    
    print_success "Disco disponível: ${available_gb}GB"
    return 0
}

# Verificação de CPU
check_cpu() {
    local cpu_cores
    cpu_cores=$(nproc 2>/dev/null || echo 1)
    
    if [ "$cpu_cores" -lt "$MIN_CPU_CORES" ]; then
        print_error "CPUs insuficientes: $cpu_cores (mínimo: $MIN_CPU_CORES)"
        return 1
    fi
    
    print_success "CPU cores: $cpu_cores"
    return 0
}

# Verificação de rede
check_network() {
    if ping -c 1 -W 5 google.com &> /dev/null; then
        print_success "Conexão com internet OK"
        return 0
    elif ping -c 1 -W 5 8.8.8.8 &> /dev/null; then
        print_success "Conexão com internet OK"
        return 0
    else
        print_warning "Sem conexão com a internet"
        return 1
    fi
}

# Verificação de portas
check_ports() {
    local ports_in_use=""
    
    for port in 80 443; do
        if command -v ss &> /dev/null; then
            if ss -tlnp 2>/dev/null | grep -q ":$port "; then
                ports_in_use="$ports_in_use $port"
            fi
        elif command -v netstat &> /dev/null; then
            if netstat -tlnp 2>/dev/null | grep -q ":$port "; then
                ports_in_use="$ports_in_use $port"
            fi
        fi
    done
    
    if [ -n "$ports_in_use" ]; then
        print_warning "Portas em uso:$ports_in_use"
        echo -n "Deseja continuar mesmo assim? (s/N): "
        read -r continue_choice
        if [ "$continue_choice" != "s" ] && [ "$continue_choice" != "S" ]; then
            exit 1
        fi
    else
        print_success "Portas 80 e 443 disponíveis"
    fi
}

# Executar todas as verificações do sistema
run_system_checks() {
    print_step "Verificando requisitos do sistema..."
    echo ""
    
    detect_os
    check_ram || true
    check_disk || true
    check_cpu || true
    check_network || true
    check_ports || true
    
    echo ""
    print_success "Verificações concluídas!"
    echo ""
}

# Instalar dependências por distro
install_dependencies() {
    print_step "Instalando dependências do sistema..."
    
    case $OS in
        ubuntu|debian)
            export DEBIAN_FRONTEND=noninteractive
            apt-get update -qq
            apt-get install -y -qq curl wget git software-properties-common \
                ca-certificates apt-transport-https gnupg lsb-release \
                openssl jq unzip htop net-tools
            ;;
        centos|rhel|almalinux|rocky)
            if [ "${OS_VERSION%%.*}" -ge 8 ]; then
                dnf install -y curl wget git ca-certificates gnupg2 \
                    openssl jq unzip htop net-tools
            else
                yum install -y curl wget git ca-certificates gnupg2 \
                    openssl jq unzip htop net-tools
            fi
            ;;
        fedora)
            dnf install -y curl wget git ca-certificates gnupg2 \
                openssl jq unzip htop net-tools
            ;;
    esac
    
    print_success "Dependências instaladas"
}

# Instalar Docker
install_docker() {
    print_step "Instalando Docker..."
    
    if command -v docker &> /dev/null; then
        local docker_version
        docker_version=$(docker --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
        print_warning "Docker já instalado: v$docker_version"
        
        # Verificar se está rodando
        if ! systemctl is-active --quiet docker 2>/dev/null; then
            systemctl start docker 2>/dev/null || true
            systemctl enable docker 2>/dev/null || true
        fi
        return
    fi
    
    # Instalar Docker
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    sh /tmp/get-docker.sh
    rm -f /tmp/get-docker.sh
    
    systemctl start docker 2>/dev/null || true
    systemctl enable docker 2>/dev/null || true
    
    add_rollback "systemctl stop docker"
    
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

# Instalar Portainer
install_portainer() {
    print_step "Instalando Portainer..."
    
    # Verificar se já existe
    if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -q "^portainer$"; then
        print_warning "Portainer já existe"
        docker start portainer 2>/dev/null || true
        return
    fi
    
    # Criar volume e container
    docker volume create portainer_data 2>/dev/null || true
    
    docker run -d \
        --name portainer \
        --restart=always \
        -p 8000:8000 \
        -p ${PORTAINER_PORT}:9443 \
        -v /var/run/docker.sock:/var/run/docker.sock \
        -v portainer_data:/data \
        portainer/portainer-ce:latest
    
    add_rollback "docker stop portainer && docker rm portainer"
    
    print_success "Portainer instalado na porta $PORTAINER_PORT"
}

# Instalar Node.js
install_nodejs() {
    print_step "Instalando Node.js 18..."
    
    if command -v node &> /dev/null; then
        local node_version
        node_version=$(node -v 2>/dev/null)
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
            if [ "$OS" = "fedora" ] || [ "${OS_VERSION%%.*}" -ge 8 ]; then
                dnf install -y nodejs
            else
                yum install -y nodejs
            fi
            ;;
    esac
    
    # Instalar PM2 globalmente
    npm install -g pm2 2>/dev/null || true
    
    print_success "Node.js instalado: $(node -v 2>/dev/null)"
}

# Instalar e configurar Nginx
install_nginx() {
    print_step "Instalando Nginx..."
    
    case $OS in
        ubuntu|debian)
            apt-get install -y nginx
            ;;
        centos|rhel|almalinux|rocky|fedora)
            if [ "$OS" = "fedora" ] || [ "${OS_VERSION%%.*}" -ge 8 ]; then
                dnf install -y nginx
            else
                yum install -y nginx
            fi
            ;;
    esac
    
    systemctl start nginx 2>/dev/null || true
    systemctl enable nginx 2>/dev/null || true
    
    add_rollback "systemctl stop nginx"
    
    print_success "Nginx instalado"
}

# Configurar Nginx para o app
configure_nginx() {
    local domain=$1
    local app_dir=$2
    
    print_step "Configurando Nginx para $domain..."
    
    # Criar diretório para sites se não existir (CentOS/RHEL)
    mkdir -p /etc/nginx/sites-available
    mkdir -p /etc/nginx/sites-enabled
    
    # Adicionar include no nginx.conf se necessário
    if ! grep -q "sites-enabled" /etc/nginx/nginx.conf 2>/dev/null; then
        # Backup
        cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.bak
        
        # Adicionar include dentro do bloco http
        sed -i '/http {/a \    include /etc/nginx/sites-enabled/*.conf;' /etc/nginx/nginx.conf 2>/dev/null || true
    fi
    
    # Criar configuração
    cat > /etc/nginx/sites-available/omniflow.conf << NGINXEOF
# OmniFlow Nginx Configuration
# Generated by auto-install.sh v$VERSION
# Date: $(date '+%Y-%m-%d %H:%M:%S')

# Rate limiting zones
limit_req_zone \$binary_remote_addr zone=api:10m rate=10r/s;
limit_req_zone \$binary_remote_addr zone=login:10m rate=5r/m;
limit_req_zone \$binary_remote_addr zone=general:10m rate=30r/s;
limit_conn_zone \$binary_remote_addr zone=conn_limit:10m;

server {
    listen 80;
    listen [::]:80;
    server_name $domain www.$domain;

    # Let's Encrypt challenge
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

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

    # API endpoints (if running local API)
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
NGINXEOF

    # Criar link simbólico
    ln -sf /etc/nginx/sites-available/omniflow.conf /etc/nginx/sites-enabled/omniflow.conf
    
    # Remover default se existir
    rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
    
    # Testar configuração
    if nginx -t 2>/dev/null; then
        systemctl reload nginx 2>/dev/null || true
        print_success "Nginx configurado para $domain"
    else
        print_error "Erro na configuração do Nginx"
        return 1
    fi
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
            if [ "${OS_VERSION%%.*}" -ge 8 ]; then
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
    
    # Verificar DNS antes de tentar SSL
    print_info "Verificando DNS para $domain..."
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || curl -s -4 icanhazip.com 2>/dev/null)
    local domain_ip
    domain_ip=$(dig +short "$domain" 2>/dev/null | tail -1)
    
    if [ "$server_ip" != "$domain_ip" ]; then
        print_warning "O domínio $domain aponta para $domain_ip, mas este servidor é $server_ip"
        print_info "Verifique suas configurações de DNS antes de instalar SSL"
        echo -n "Deseja tentar mesmo assim? (s/N): "
        read -r try_ssl
        if [ "$try_ssl" != "s" ] && [ "$try_ssl" != "S" ]; then
            return 1
        fi
    fi
    
    # Obter certificado
    if certbot --nginx -d "$domain" -d "www.$domain" \
        --non-interactive --agree-tos --email "$email" \
        --redirect --hsts --staple-ocsp 2>/dev/null; then
        
        print_success "SSL instalado com sucesso!"
        HAS_SSL=true
        
        # Configurar renovação automática
        if ! crontab -l 2>/dev/null | grep -q "certbot renew"; then
            (crontab -l 2>/dev/null; echo "0 3 * * * /usr/bin/certbot renew --quiet --post-hook 'systemctl reload nginx'") | crontab -
            print_success "Renovação automática configurada"
        fi
    else
        print_warning "Não foi possível obter certificado SSL"
        print_info "Você pode configurar manualmente depois com: certbot --nginx -d $domain"
        return 1
    fi
}

# Configurar firewall
configure_firewall() {
    print_step "Configurando firewall..."
    
    if command -v ufw &> /dev/null; then
        ufw allow 22/tcp comment 'SSH' 2>/dev/null || true
        ufw allow 80/tcp comment 'HTTP' 2>/dev/null || true
        ufw allow 443/tcp comment 'HTTPS' 2>/dev/null || true
        if [ "$INSTALL_PORTAINER" = true ]; then
            ufw allow ${PORTAINER_PORT}/tcp comment 'Portainer' 2>/dev/null || true
        fi
        ufw --force enable 2>/dev/null || true
        print_success "UFW configurado"
    elif command -v firewall-cmd &> /dev/null; then
        firewall-cmd --permanent --add-service=ssh 2>/dev/null || true
        firewall-cmd --permanent --add-service=http 2>/dev/null || true
        firewall-cmd --permanent --add-service=https 2>/dev/null || true
        if [ "$INSTALL_PORTAINER" = true ]; then
            firewall-cmd --permanent --add-port=${PORTAINER_PORT}/tcp 2>/dev/null || true
        fi
        firewall-cmd --reload 2>/dev/null || true
        print_success "Firewalld configurado"
    else
        print_warning "Nenhum firewall detectado"
    fi
}

# Clonar e configurar o projeto
setup_project() {
    print_step "Configurando projeto..."
    
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || exit 1
    
    add_rollback "rm -rf $APP_DIR"
    
    # Clonar ou atualizar repositório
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
    
    # Criar arquivo .env
    cat > .env << ENVEOF
# OmniFlow Environment Configuration
# Generated by auto-install.sh v$VERSION
# Date: $(date '+%Y-%m-%d %H:%M:%S')

VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID

# Production settings
NODE_ENV=production
ENVEOF
    
    chmod 600 .env
    
    # Instalar dependências
    print_info "Instalando dependências do projeto..."
    npm ci --production=false 2>/dev/null || npm install 2>/dev/null
    
    # Build do projeto
    print_info "Compilando projeto..."
    npm run build 2>/dev/null || {
        print_error "Falha ao compilar projeto"
        return 1
    }
    
    print_success "Projeto configurado"
}

# Criar scripts de manutenção
create_maintenance_scripts() {
    print_step "Criando scripts de manutenção..."
    
    # Criar diretório para backups
    mkdir -p "$BACKUP_DIR"
    
    # Script de backup
    cat > /usr/local/bin/omniflow-backup << 'BACKUPEOF'
#!/bin/bash
# OmniFlow Backup Script v3.0

BACKUP_DIR="/backups/omniflow"
DATE=$(date +%Y%m%d_%H%M%S)
RETENTION_DAYS=30

mkdir -p "$BACKUP_DIR"

echo "[$DATE] Starting OmniFlow backup..."

# Backup application
if [ -d "/opt/omniflow" ]; then
    tar czf "$BACKUP_DIR/omniflow_app_$DATE.tar.gz" \
        --exclude='node_modules' \
        --exclude='dist' \
        --exclude='.git' \
        /opt/omniflow 2>/dev/null
    echo "  ✓ Application backed up"
fi

# Backup Nginx config
if [ -f "/etc/nginx/sites-available/omniflow.conf" ]; then
    cp /etc/nginx/sites-available/omniflow.conf "$BACKUP_DIR/nginx_$DATE.conf"
    echo "  ✓ Nginx config backed up"
fi

# Backup Docker volumes (if using Docker)
if command -v docker &> /dev/null; then
    docker run --rm \
        -v omniflow_data:/data \
        -v "$BACKUP_DIR":/backup \
        alpine tar czf /backup/docker_volumes_$DATE.tar.gz /data 2>/dev/null || true
    echo "  ✓ Docker volumes backed up"
fi

# Clean old backups
find "$BACKUP_DIR" -name "*.tar.gz" -mtime +$RETENTION_DAYS -delete 2>/dev/null
find "$BACKUP_DIR" -name "*.conf" -mtime +$RETENTION_DAYS -delete 2>/dev/null

echo "[$DATE] Backup completed!"
echo "  Location: $BACKUP_DIR"
BACKUPEOF
    chmod +x /usr/local/bin/omniflow-backup
    
    # Script de atualização
    cat > /usr/local/bin/omniflow-update << 'UPDATEEOF'
#!/bin/bash
# OmniFlow Update Script v3.0

set -e

APP_DIR="/opt/omniflow"

echo "╔═══════════════════════════════════════════════════════════╗"
echo "║           OmniFlow - Atualizando Sistema                  ║"
echo "╚═══════════════════════════════════════════════════════════╝"
echo ""

# Backup antes de atualizar
echo "▶ Criando backup de segurança..."
/usr/local/bin/omniflow-backup

cd "$APP_DIR"

# Atualizar código
echo "▶ Baixando atualizações..."
git fetch --all
git reset --hard origin/main 2>/dev/null || git reset --hard origin/master

# Atualizar dependências
echo "▶ Atualizando dependências..."
npm ci --production=false 2>/dev/null || npm install

# Build
echo "▶ Compilando..."
npm run build

# Reiniciar serviços
echo "▶ Reiniciando serviços..."
pm2 restart omniflow 2>/dev/null || true
systemctl reload nginx 2>/dev/null || true

echo ""
echo "✓ Atualização concluída com sucesso!"
UPDATEEOF
    chmod +x /usr/local/bin/omniflow-update
    
    # Script de health check
    cat > /usr/local/bin/omniflow-health << 'HEALTHEOF'
#!/bin/bash
# OmniFlow Health Check v3.0

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

ERRORS=0

echo ""
echo -e "${BLUE}╔═══════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║           OmniFlow - Health Check                         ║${NC}"
echo -e "${BLUE}╚═══════════════════════════════════════════════════════════╝${NC}"
echo ""

# Check Nginx
echo -n "  Nginx:           "
if systemctl is-active --quiet nginx 2>/dev/null; then
    echo -e "${GREEN}● Ativo${NC}"
else
    echo -e "${RED}● Inativo${NC}"
    ((ERRORS++))
fi

# Check Docker
echo -n "  Docker:          "
if systemctl is-active --quiet docker 2>/dev/null; then
    echo -e "${GREEN}● Ativo${NC}"
else
    echo -e "${YELLOW}○ Não instalado${NC}"
fi

# Check Portainer
echo -n "  Portainer:       "
if docker ps --format '{{.Names}}' 2>/dev/null | grep -q "^portainer$"; then
    echo -e "${GREEN}● Ativo${NC}"
else
    echo -e "${YELLOW}○ Não instalado${NC}"
fi

# Check HTTP response
echo -n "  HTTP (80):       "
if curl -s -o /dev/null -w "%{http_code}" http://localhost/ 2>/dev/null | grep -qE "200|301|302"; then
    echo -e "${GREEN}● OK${NC}"
else
    echo -e "${RED}● Erro${NC}"
    ((ERRORS++))
fi

# Check HTTPS
echo -n "  HTTPS (443):     "
if curl -sk -o /dev/null -w "%{http_code}" https://localhost/ 2>/dev/null | grep -qE "200|301|302"; then
    echo -e "${GREEN}● OK${NC}"
elif [ ! -f /etc/letsencrypt/live/*/fullchain.pem ]; then
    echo -e "${YELLOW}○ Não configurado${NC}"
else
    echo -e "${RED}● Erro${NC}"
    ((ERRORS++))
fi

# Check SSL certificate
echo -n "  SSL Certificate: "
if ls /etc/letsencrypt/live/*/fullchain.pem 2>/dev/null | head -1 | xargs test -f 2>/dev/null; then
    CERT_FILE=$(ls /etc/letsencrypt/live/*/fullchain.pem 2>/dev/null | head -1)
    EXPIRY=$(openssl x509 -enddate -noout -in "$CERT_FILE" 2>/dev/null | cut -d= -f2)
    DAYS_LEFT=$(( ($(date -d "$EXPIRY" +%s) - $(date +%s)) / 86400 ))
    if [ "$DAYS_LEFT" -gt 30 ]; then
        echo -e "${GREEN}● Válido ($DAYS_LEFT dias)${NC}"
    elif [ "$DAYS_LEFT" -gt 0 ]; then
        echo -e "${YELLOW}● Expira em $DAYS_LEFT dias${NC}"
    else
        echo -e "${RED}● Expirado${NC}"
        ((ERRORS++))
    fi
else
    echo -e "${YELLOW}○ Não instalado${NC}"
fi

# Check disk space
echo -n "  Disco:           "
DISK_USAGE=$(df -h / 2>/dev/null | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$DISK_USAGE" -lt 80 ]; then
    echo -e "${GREEN}● ${DISK_USAGE}% usado${NC}"
elif [ "$DISK_USAGE" -lt 90 ]; then
    echo -e "${YELLOW}● ${DISK_USAGE}% usado (alerta)${NC}"
else
    echo -e "${RED}● ${DISK_USAGE}% usado (crítico)${NC}"
    ((ERRORS++))
fi

# Check memory
echo -n "  Memória:         "
MEM_USAGE=$(free 2>/dev/null | grep Mem | awk '{print int($3/$2 * 100)}')
if [ "$MEM_USAGE" -lt 80 ]; then
    echo -e "${GREEN}● ${MEM_USAGE}% usado${NC}"
elif [ "$MEM_USAGE" -lt 90 ]; then
    echo -e "${YELLOW}● ${MEM_USAGE}% usado (alerta)${NC}"
else
    echo -e "${RED}● ${MEM_USAGE}% usado (crítico)${NC}"
    ((ERRORS++))
fi

# Check firewall
echo -n "  Firewall:        "
if command -v ufw &> /dev/null && ufw status 2>/dev/null | grep -q "active"; then
    echo -e "${GREEN}● UFW Ativo${NC}"
elif command -v firewall-cmd &> /dev/null && firewall-cmd --state 2>/dev/null | grep -q "running"; then
    echo -e "${GREEN}● Firewalld Ativo${NC}"
else
    echo -e "${YELLOW}○ Não detectado${NC}"
fi

echo ""
echo "───────────────────────────────────────────────────────────────"
if [ $ERRORS -eq 0 ]; then
    echo -e "${GREEN}  ✓ Todos os checks passaram!${NC}"
    exit 0
else
    echo -e "${RED}  ✗ $ERRORS problema(s) encontrado(s)${NC}"
    exit 1
fi
HEALTHEOF
    chmod +x /usr/local/bin/omniflow-health
    
    # Script de restauração
    cat > /usr/local/bin/omniflow-restore << 'RESTOREEOF'
#!/bin/bash
# OmniFlow Restore Script v3.0

BACKUP_DIR="/backups/omniflow"

echo "╔═══════════════════════════════════════════════════════════╗"
echo "║           OmniFlow - Restaurar Backup                     ║"
echo "╚═══════════════════════════════════════════════════════════╝"
echo ""

# Listar backups disponíveis
echo "Backups disponíveis:"
echo ""
ls -la "$BACKUP_DIR"/*.tar.gz 2>/dev/null | tail -10
echo ""

echo -n "Digite o nome do arquivo de backup (ou 'q' para sair): "
read -r backup_file

if [ "$backup_file" = "q" ]; then
    echo "Cancelado."
    exit 0
fi

if [ ! -f "$BACKUP_DIR/$backup_file" ]; then
    echo "Arquivo não encontrado: $BACKUP_DIR/$backup_file"
    exit 1
fi

echo ""
echo "⚠ ATENÇÃO: Isso irá substituir a instalação atual!"
echo -n "Deseja continuar? (s/N): "
read -r confirm

if [ "$confirm" != "s" ] && [ "$confirm" != "S" ]; then
    echo "Cancelado."
    exit 0
fi

echo ""
echo "▶ Criando backup do estado atual..."
/usr/local/bin/omniflow-backup

echo "▶ Restaurando backup..."
cd /
tar xzf "$BACKUP_DIR/$backup_file"

echo "▶ Reinstalando dependências..."
cd /opt/omniflow
npm install

echo "▶ Recompilando..."
npm run build

echo "▶ Reiniciando serviços..."
systemctl reload nginx 2>/dev/null || true

echo ""
echo "✓ Restauração concluída!"
RESTOREEOF
    chmod +x /usr/local/bin/omniflow-restore
    
    # Configurar cron para backup diário
    if ! crontab -l 2>/dev/null | grep -q "omniflow-backup"; then
        (crontab -l 2>/dev/null; echo "0 3 * * * /usr/local/bin/omniflow-backup >> /var/log/omniflow-backup.log 2>&1") | crontab -
    fi
    
    print_success "Scripts de manutenção criados"
    print_info "Comandos disponíveis: omniflow-backup, omniflow-update, omniflow-health, omniflow-restore"
}

# Exibir resumo da instalação
show_summary() {
    local domain=$1
    local has_ssl=$2
    local with_portainer=$3
    
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || curl -s -4 icanhazip.com 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo ""
    echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║                                                               ║${NC}"
    echo -e "${GREEN}║   ✓ Instalação do OmniFlow concluída com sucesso!            ║${NC}"
    echo -e "${GREEN}║                                                               ║${NC}"
    echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    echo -e "  ${CYAN}URLs de Acesso:${NC}"
    if [ "$has_ssl" = "true" ]; then
        echo -e "    • Aplicação:  ${WHITE}https://$domain${NC}"
    else
        echo -e "    • Aplicação:  ${WHITE}http://$domain${NC}"
    fi
    
    if [ "$with_portainer" = "true" ]; then
        echo -e "    • Portainer:  ${WHITE}https://$server_ip:$PORTAINER_PORT${NC}"
    fi
    
    echo ""
    echo -e "  ${CYAN}Informações:${NC}"
    echo -e "    • Diretório:  ${YELLOW}$APP_DIR${NC}"
    echo -e "    • Logs:       ${YELLOW}$LOG_FILE${NC}"
    echo -e "    • Backups:    ${YELLOW}$BACKUP_DIR${NC}"
    echo ""
    echo -e "  ${MAGENTA}Comandos Úteis:${NC}"
    echo "    omniflow-health   - Verificar saúde do sistema"
    echo "    omniflow-backup   - Executar backup manual"
    echo "    omniflow-update   - Atualizar o sistema"
    echo "    omniflow-restore  - Restaurar backup"
    echo ""
    echo -e "  ${MAGENTA}Próximos Passos:${NC}"
    echo "    1. Acesse o sistema e crie sua conta"
    echo "    2. O primeiro usuário será Super Admin"
    echo "    3. Configure a landing page e branding"
    echo "    4. Crie planos e configure gateways de pagamento"
    echo "    5. Crie tenants e configure canais"
    echo ""
}

# Menu de instalação
show_menu() {
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║               Escolha o tipo de instalação:                   ║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "  ${WHITE}1)${NC} VPS/Servidor     - Instalação completa com Docker, Nginx, SSL e Portainer"
    echo -e "  ${WHITE}2)${NC} Portainer Only   - Apenas Portainer (gerenciamento Docker via UI)"
    echo -e "  ${WHITE}3)${NC} Docker Compose   - Instalação via Docker Compose (sem Portainer)"
    echo -e "  ${WHITE}4)${NC} cPanel           - Instruções para hospedagem cPanel"
    echo -e "  ${WHITE}5)${NC} Localhost        - Desenvolvimento local"
    echo -e "  ${WHITE}6)${NC} VirtualBox       - Instalação em VM de teste"
    echo -e "  ${WHITE}7)${NC} Sair"
    echo ""
    echo -n "  Digite sua escolha [1-7]: "
    read -r CHOICE
    echo ""
}

# Coletar informações do projeto
collect_project_info() {
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║               Configuração do OmniFlow                        ║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    echo -n "  URL do repositório Git: "
    read -r REPO_URL
    
    echo -n "  Seu domínio (ex: omniflow.com.br): "
    read -r DOMAIN
    
    echo -n "  Seu email (para SSL e notificações): "
    read -r EMAIL
    
    echo -n "  URL do Supabase: "
    read -r SUPABASE_URL
    
    echo -n "  Chave pública do Supabase: "
    read -r SUPABASE_KEY
    
    echo -n "  ID do projeto Supabase: "
    read -r SUPABASE_PROJECT_ID
    
    echo ""
    echo -n "  Instalar SSL automático (Let's Encrypt)? (S/n): "
    read -r ssl_choice
    ssl_choice=${ssl_choice:-S}
    if [ "$ssl_choice" = "S" ] || [ "$ssl_choice" = "s" ]; then
        INSTALL_SSL=true
    fi
    
    echo -n "  Instalar Portainer (gerenciamento Docker via UI)? (S/n): "
    read -r portainer_choice
    portainer_choice=${portainer_choice:-S}
    if [ "$portainer_choice" = "S" ] || [ "$portainer_choice" = "s" ]; then
        INSTALL_PORTAINER=true
    fi
    
    echo ""
}

# Instalação em VPS
install_vps() {
    print_info "Iniciando instalação em VPS..."
    echo ""
    
    # Verificações do sistema
    run_system_checks
    
    # Coletar informações
    collect_project_info
    
    print_step "Iniciando instalação..."
    echo ""
    
    # Instalação
    install_dependencies
    install_docker
    install_nodejs
    install_nginx
    
    # Portainer (se selecionado)
    if [ "$INSTALL_PORTAINER" = true ]; then
        install_portainer
    fi
    
    # Configurar projeto
    setup_project
    
    # Configurar Nginx
    configure_nginx "$DOMAIN" "$APP_DIR"
    
    # SSL
    if [ "$INSTALL_SSL" = true ]; then
        install_ssl "$DOMAIN" "$EMAIL"
    fi
    
    # Firewall
    configure_firewall
    
    # Scripts de manutenção
    create_maintenance_scripts
    
    # Resumo
    show_summary "$DOMAIN" "$HAS_SSL" "$INSTALL_PORTAINER"
}

# Instalação apenas Portainer
install_portainer_only() {
    print_info "Instalando apenas Portainer..."
    echo ""
    
    check_root
    run_system_checks
    
    install_dependencies
    install_docker
    
    INSTALL_PORTAINER=true
    install_portainer
    configure_firewall
    
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
    
    echo ""
    echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║   ✓ Portainer instalado com sucesso!                         ║${NC}"
    echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "  ${CYAN}Acesse:${NC} ${WHITE}https://$server_ip:$PORTAINER_PORT${NC}"
    echo ""
    echo -e "  ${YELLOW}Na primeira vez, você precisará criar uma senha de admin.${NC}"
    echo ""
}

# Instalação via Docker Compose
install_docker_compose() {
    print_info "Instalação via Docker Compose..."
    echo ""
    
    run_system_checks
    
    # Coletar informações
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║               Configuração do OmniFlow                        ║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    echo -n "  URL do repositório Git: "
    read -r REPO_URL
    
    echo -n "  URL do Supabase: "
    read -r SUPABASE_URL
    
    echo -n "  Chave pública do Supabase: "
    read -r SUPABASE_KEY
    
    echo -n "  ID do projeto Supabase: "
    read -r SUPABASE_PROJECT_ID
    
    echo ""
    
    install_dependencies
    install_docker
    
    # Clonar e configurar
    mkdir -p "$APP_DIR"
    cd "$APP_DIR" || exit 1
    
    if [ -d ".git" ]; then
        git pull
    else
        git clone "$REPO_URL" .
    fi
    
    # Criar .env
    cat > .env << ENVEOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
NODE_ENV=production
ENVEOF
    
    # Build e start
    docker-compose up -d --build
    
    echo ""
    echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║   ✓ OmniFlow instalado via Docker Compose!                   ║${NC}"
    echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    local server_ip
    server_ip=$(curl -s -4 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
    echo -e "  ${CYAN}Acesse:${NC} ${WHITE}http://$server_ip${NC}"
    echo ""
    echo -e "  ${MAGENTA}Comandos úteis:${NC}"
    echo "    docker-compose logs -f    - Ver logs"
    echo "    docker-compose restart    - Reiniciar"
    echo "    docker-compose down       - Parar"
    echo ""
}

# Instruções para cPanel
install_cpanel() {
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║               Instalação em cPanel                            ║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "${WHITE}Siga os passos abaixo para instalar o OmniFlow em hospedagem cPanel:${NC}"
    echo ""
    echo -e "${YELLOW}1. Clone o repositório em sua máquina local:${NC}"
    echo "   git clone <url-do-repositorio> omniflow"
    echo "   cd omniflow"
    echo ""
    echo -e "${YELLOW}2. Crie o arquivo .env com suas credenciais Supabase:${NC}"
    echo '   VITE_SUPABASE_URL=sua_url'
    echo '   VITE_SUPABASE_PUBLISHABLE_KEY=sua_chave'
    echo '   VITE_SUPABASE_PROJECT_ID=seu_id'
    echo ""
    echo -e "${YELLOW}3. Instale as dependências e faça o build:${NC}"
    echo "   npm install"
    echo "   npm run build"
    echo ""
    echo -e "${YELLOW}4. No cPanel, vá em File Manager e acesse public_html${NC}"
    echo ""
    echo -e "${YELLOW}5. Faça upload de TODOS os arquivos da pasta 'dist' para public_html${NC}"
    echo ""
    echo -e "${YELLOW}6. Crie um arquivo .htaccess em public_html com o conteúdo:${NC}"
    echo ""
    cat << 'HTACCESSEOF'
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
    Header set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>

# Gzip compression
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/plain text/html text/css
    AddOutputFilterByType DEFLATE application/javascript application/json
</IfModule>

# Cache static files
<IfModule mod_expires.c>
    ExpiresActive On
    ExpiresByType image/jpg "access plus 1 year"
    ExpiresByType image/jpeg "access plus 1 year"
    ExpiresByType image/png "access plus 1 year"
    ExpiresByType image/gif "access plus 1 year"
    ExpiresByType image/svg+xml "access plus 1 year"
    ExpiresByType text/css "access plus 1 month"
    ExpiresByType application/javascript "access plus 1 month"
</IfModule>
HTACCESSEOF
    echo ""
    echo -e "${YELLOW}7. Configure SSL no cPanel (Let's Encrypt gratuito ou seu certificado)${NC}"
    echo ""
    echo -e "${GREEN}✓ Pronto! Acesse seu domínio para usar o OmniFlow.${NC}"
    echo ""
    echo -n "Pressione ENTER para voltar ao menu..."
    read -r
}

# Instalação Localhost
install_localhost() {
    print_info "Instalação para desenvolvimento local..."
    echo ""
    
    # Verificar Node.js
    if ! command -v node &> /dev/null; then
        print_error "Node.js não encontrado. Instale Node.js 18+ primeiro."
        echo ""
        echo "  Download: https://nodejs.org/"
        echo "  ou via nvm: curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash"
        echo ""
        return 1
    fi
    
    print_success "Node.js encontrado: $(node -v)"
    
    # Coletar informações
    echo ""
    echo -n "  Caminho de instalação (padrão: ./omniflow): "
    read -r INSTALL_PATH
    INSTALL_PATH=${INSTALL_PATH:-./omniflow}
    
    echo -n "  URL do repositório Git: "
    read -r REPO_URL
    
    echo -n "  URL do Supabase: "
    read -r SUPABASE_URL
    
    echo -n "  Chave pública do Supabase: "
    read -r SUPABASE_KEY
    
    echo -n "  ID do projeto Supabase: "
    read -r SUPABASE_PROJECT_ID
    
    echo ""
    
    mkdir -p "$INSTALL_PATH"
    cd "$INSTALL_PATH" || exit 1
    
    # Clonar
    if [ -d ".git" ]; then
        print_info "Atualizando repositório..."
        git pull
    else
        print_info "Clonando repositório..."
        git clone "$REPO_URL" .
    fi
    
    # Configurar .env
    cat > .env << ENVEOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
ENVEOF
    
    # Instalar dependências
    print_info "Instalando dependências..."
    npm install
    
    echo ""
    echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║   ✓ Instalação para desenvolvimento concluída!               ║${NC}"
    echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "  ${CYAN}Para iniciar o servidor de desenvolvimento:${NC}"
    echo "    cd $INSTALL_PATH"
    echo "    npm run dev"
    echo ""
    echo -e "  ${CYAN}O servidor estará disponível em:${NC}"
    echo "    http://localhost:5173"
    echo ""
}

# Instalação VirtualBox
install_virtualbox() {
    print_info "Instalação em VirtualBox..."
    echo ""
    print_info "Esta instalação é similar à VPS, otimizada para VM de teste."
    echo ""
    
    install_vps
}

# Menu principal
main() {
    # Inicializar log
    mkdir -p "$(dirname $LOG_FILE)" 2>/dev/null || true
    echo "[$VERSION] Installation started at $(date)" > "$LOG_FILE" 2>/dev/null || true
    
    show_banner
    check_root
    
    while true; do
        show_menu
        
        case $CHOICE in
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
                # Não sair, voltar ao menu
                show_banner
                ;;
            5)
                install_localhost
                break
                ;;
            6)
                install_virtualbox
                break
                ;;
            7)
                print_info "Saindo..."
                exit 0
                ;;
            *)
                print_error "Opção inválida: '$CHOICE'"
                echo ""
                echo "Por favor, digite um número de 1 a 7."
                echo ""
                sleep 2
                show_banner
                ;;
        esac
    done
}

# Executar
main "$@"
