#!/bin/bash

# =============================================================================
# OmniFlow SSL/HTTPS Setup Script v8.3.0
# Standalone script for configuring Let's Encrypt SSL certificates
# =============================================================================
#
# NAO usar set -e - tratamento de erro manual para maior controle
#
# Autor: Edton180
# Copyright: 2024-2026 OmniFlow
# Licença: MIT
#

# Reset de cores
tput init 2>/dev/null || true

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
WHITE='\033[1;37m'
NC='\033[0m'

# Variáveis
VERSION="8.3.0"
PIX_KEY="04646947285"

print_success() { echo -e "${GREEN}✓${NC} $1"; }
print_error() { echo -e "${RED}✗${NC} $1"; }
print_warning() { echo -e "${YELLOW}!${NC} $1"; }
print_info() { echo -e "${BLUE}ℹ${NC} $1"; }
print_step() { echo -e "\n${BLUE}==>${NC} $1"; }

# Verificar reboot pendente
check_reboot_required() {
    if [ -f /var/run/reboot-required ]; then
        print_warning "Sistema precisa reiniciar antes de continuar!"
        print_info "Execute: sudo reboot"
        exit 1
    fi
}

# =============================================================================
# Check Requirements
# =============================================================================

check_requirements() {
    print_step "Verificando requisitos..."
    
    # Check if running as root
    if [ "$EUID" -ne 0 ]; then
        print_error "Por favor, execute como root (sudo)"
        exit 1
    fi
    
    # Check reboot
    check_reboot_required
    
    # Check if domain is provided
    if [ -z "$1" ]; then
        print_error "Domínio não fornecido"
        echo ""
        echo "Uso: $0 <dominio> [email]"
        echo "Exemplo: $0 app.exemplo.com admin@exemplo.com"
        exit 1
    fi
    
    DOMAIN=$1
    EMAIL=${2:-"admin@$DOMAIN"}
    
    print_success "Domínio: $DOMAIN"
    print_success "Email: $EMAIL"
    
    # Check DNS
    print_info "Verificando resolução DNS..."
    if ! host "$DOMAIN" > /dev/null 2>&1; then
        print_warning "DNS para $DOMAIN não encontrado. Verifique se o DNS está configurado."
        echo -n "Continuar mesmo assim? (s/N): "
        read -r REPLY </dev/tty
        echo
        if [[ ! $REPLY =~ ^[Ss]$ ]]; then
            exit 1
        fi
    else
        print_success "Resolução DNS OK"
    fi
    
    # Check if port 80 is available
    if netstat -tuln 2>/dev/null | grep -q ":80 " || ss -tuln 2>/dev/null | grep -q ":80 "; then
        print_info "Porta 80 está em uso. Usando método webroot."
        USE_WEBROOT=true
    else
        print_info "Porta 80 disponível. Usando método standalone."
        USE_WEBROOT=false
    fi
}

# =============================================================================
# Install Certbot
# =============================================================================

install_certbot() {
    print_step "Instalando Certbot..."
    
    # Detect OS
    if [ -f /etc/debian_version ]; then
        # Debian/Ubuntu
        export DEBIAN_FRONTEND=noninteractive
        apt-get update -qq
        apt-get install -y certbot python3-certbot-nginx 2>/dev/null || apt-get install -y certbot
        if [ $? -eq 0 ]; then
            print_success "Certbot instalado (Debian/Ubuntu)"
        else
            print_error "Falha ao instalar Certbot"
            exit 1
        fi
        
    elif [ -f /etc/redhat-release ]; then
        # CentOS/RHEL
        if command -v dnf &> /dev/null; then
            dnf install -y certbot python3-certbot-nginx 2>/dev/null || dnf install -y certbot
        else
            yum install -y certbot python3-certbot-nginx 2>/dev/null || yum install -y certbot
        fi
        if [ $? -eq 0 ]; then
            print_success "Certbot instalado (CentOS/RHEL)"
        else
            print_error "Falha ao instalar Certbot"
            exit 1
        fi
        
    elif [ -f /etc/alpine-release ]; then
        # Alpine
        apk add --no-cache certbot certbot-nginx
        if [ $? -eq 0 ]; then
            print_success "Certbot instalado (Alpine)"
        else
            print_error "Falha ao instalar Certbot"
            exit 1
        fi
        
    else
        print_error "Sistema operacional não suportado"
        exit 1
    fi
}

# =============================================================================
# Obtain Certificate
# =============================================================================

obtain_certificate() {
    print_step "Obtendo certificado SSL para $DOMAIN..."
    
    # Create webroot directory if using webroot method
    if [ "$USE_WEBROOT" = true ]; then
        WEBROOT="/var/www/html"
        mkdir -p "$WEBROOT/.well-known/acme-challenge"
        
        # Try with nginx plugin first
        if command -v nginx &> /dev/null; then
            print_info "Tentando com plugin nginx..."
            if certbot --nginx -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive --redirect 2>/dev/null; then
                print_success "Certificado obtido com plugin nginx"
                return 0
            fi
        fi
        
        # Fallback to webroot
        print_info "Tentando com método webroot..."
        if certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive 2>/dev/null; then
            print_success "Certificado obtido com método webroot"
            return 0
        fi
    else
        # Standalone method (port 80 must be free)
        print_info "Usando método standalone..."
        if certbot certonly --standalone -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive 2>/dev/null; then
            print_success "Certificado obtido com método standalone"
            return 0
        fi
    fi
    
    print_error "Falha ao obter certificado"
    print_info "Problemas comuns:"
    echo "  1. DNS não apontando para este servidor"
    echo "  2. Porta 80 bloqueada por firewall"
    echo "  3. Muitas requisições de certificado (rate limit)"
    exit 1
}

# =============================================================================
# Configure Nginx
# =============================================================================

configure_nginx() {
    print_step "Configurando Nginx para HTTPS..."
    
    NGINX_CONF="/etc/nginx/sites-available/$DOMAIN"
    NGINX_ENABLED="/etc/nginx/sites-enabled/$DOMAIN"
    
    # Check if nginx is installed
    if ! command -v nginx &> /dev/null; then
        print_warning "Nginx não instalado. Pulando configuração do nginx."
        print_info "Configure manualmente seu servidor web usando:"
        echo "  Certificado: /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
        echo "  Chave Privada: /etc/letsencrypt/live/$DOMAIN/privkey.pem"
        return
    fi
    
    # Backup existing config
    if [ -f "$NGINX_CONF" ]; then
        cp "$NGINX_CONF" "$NGINX_CONF.backup.$(date +%Y%m%d%H%M%S)"
        print_info "Configuração existente salva como backup"
    fi
    
    # Create nginx configuration
    cat > "$NGINX_CONF" << EOF
# OmniFlow HTTPS Configuration for $DOMAIN
# Generated by setup-ssl.sh v$VERSION on $(date)

# Rate limiting zones
limit_req_zone \$binary_remote_addr zone=api:10m rate=10r/s;
limit_req_zone \$binary_remote_addr zone=login:10m rate=5r/s;
limit_req_zone \$binary_remote_addr zone=general:10m rate=30r/s;
limit_conn_zone \$binary_remote_addr zone=conn_limit:10m;

# HTTP to HTTPS redirect
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    
    # Let's Encrypt challenge
    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }
    
    # Redirect all HTTP to HTTPS
    location / {
        return 301 https://\$host\$request_uri;
    }
}

# HTTPS server
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $DOMAIN;
    
    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/$DOMAIN/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$DOMAIN/privkey.pem;
    
    # SSL Security Settings
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:50m;
    ssl_session_tickets off;
    
    # Modern TLS configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    
    # HSTS
    add_header Strict-Transport-Security "max-age=63072000" always;
    
    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
    
    # OCSP Stapling
    ssl_stapling on;
    ssl_stapling_verify on;
    resolver 8.8.8.8 8.8.4.4 valid=300s;
    resolver_timeout 5s;
    
    # Root directory
    root /var/www/omniflow;
    index index.html;
    
    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml+rss;
    
    # Connection limits
    limit_conn conn_limit 50;
    
    # Static files with caching
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }
    
    # API endpoints with rate limiting
    location /api/ {
        limit_req zone=api burst=20 nodelay;
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
    
    # Auth endpoints with stricter rate limiting
    location /auth/ {
        limit_req zone=login burst=5 nodelay;
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
    
    # Health check
    location /health {
        access_log off;
        return 200 'OK';
        add_header Content-Type text/plain;
    }
    
    # Block common attack patterns
    location ~ /\. {
        deny all;
    }
    
    location ~* (\.env|\.git|\.htaccess|\.htpasswd|\.DS_Store)$ {
        deny all;
    }
    
    # SPA routing
    location / {
        limit_req zone=general burst=50 nodelay;
        try_files \$uri \$uri/ /index.html;
    }
    
    # Error pages
    error_page 500 502 503 504 /50x.html;
    location = /50x.html {
        root /usr/share/nginx/html;
    }
}
EOF
    
    # Enable site
    ln -sf "$NGINX_CONF" "$NGINX_ENABLED" 2>/dev/null || true
    
    # Test nginx configuration
    if nginx -t 2>/dev/null; then
        print_success "Configuração Nginx válida"
        
        # Reload nginx
        systemctl reload nginx 2>/dev/null || nginx -s reload
        print_success "Nginx recarregado"
    else
        print_error "Teste de configuração Nginx falhou"
        print_info "Verifique: $NGINX_CONF"
        exit 1
    fi
}

# =============================================================================
# Setup Auto-Renewal
# =============================================================================

setup_renewal() {
    print_step "Configurando renovação automática..."
    
    # Check if systemd timer is available
    if systemctl list-timers 2>/dev/null | grep -q certbot; then
        print_success "Timer systemd já configurado"
        systemctl enable certbot.timer 2>/dev/null || true
        systemctl start certbot.timer 2>/dev/null || true
    else
        # Setup cron job as fallback
        CRON_CMD="0 0,12 * * * root certbot renew --quiet --post-hook 'systemctl reload nginx'"
        
        if ! grep -q "certbot renew" /etc/crontab 2>/dev/null; then
            echo "$CRON_CMD" >> /etc/crontab
            print_success "Cron job adicionado para renovação automática"
        else
            print_info "Cron job já existe"
        fi
    fi
    
    # Create renewal hook for nginx
    mkdir -p /etc/letsencrypt/renewal-hooks/post
    cat > /etc/letsencrypt/renewal-hooks/post/reload-nginx.sh << 'EOF'
#!/bin/bash
# Reload nginx after certificate renewal
if command -v nginx &> /dev/null && systemctl is-active --quiet nginx; then
    systemctl reload nginx
fi
EOF
    chmod +x /etc/letsencrypt/renewal-hooks/post/reload-nginx.sh
    print_success "Hook de renovação criado"
    
    # Test renewal
    print_info "Testando renovação (dry run)..."
    if certbot renew --dry-run 2>/dev/null; then
        print_success "Teste de renovação passou"
    else
        print_warning "Teste de renovação teve problemas - certificados ainda funcionarão"
    fi
}

# =============================================================================
# Verify Installation
# =============================================================================

verify_installation() {
    print_step "Verificando instalação SSL..."
    
    # Wait for nginx to reload
    sleep 2
    
    # Test HTTPS connection
    print_info "Testando conexão HTTPS..."
    if curl -sI "https://$DOMAIN" 2>/dev/null | head -1 | grep -q "200\|301\|302"; then
        print_success "HTTPS está funcionando!"
    else
        print_warning "Não foi possível verificar HTTPS - pode levar um momento para propagar"
    fi
    
    # Check certificate details
    print_info "Informações do certificado:"
    echo ""
    openssl s_client -connect "$DOMAIN:443" -servername "$DOMAIN" </dev/null 2>/dev/null | openssl x509 -noout -dates -issuer 2>/dev/null | while read line; do
        echo "  $line"
    done
    echo ""
    
    # Show certificate files
    print_info "Arquivos do certificado:"
    echo "  Certificado: /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
    echo "  Chave Privada: /etc/letsencrypt/live/$DOMAIN/privkey.pem"
    echo "  Chain: /etc/letsencrypt/live/$DOMAIN/chain.pem"
}

# =============================================================================
# Main
# =============================================================================

main() {
    echo ""
    echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}                    OmniFlow SSL/HTTPS Setup v$VERSION${NC}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════════════${NC}"
    echo ""
    
    check_requirements "$@"
    install_certbot
    obtain_certificate
    configure_nginx
    setup_renewal
    verify_installation
    
    echo ""
    echo -e "${GREEN}═══════════════════════════════════════════════════════════════════════════════${NC}"
    echo -e "${GREEN}                        ✅ Configuração SSL Concluída!                         ${NC}"
    echo -e "${GREEN}═══════════════════════════════════════════════════════════════════════════════${NC}"
    echo ""
    echo "Seu OmniFlow agora está protegido com HTTPS:"
    echo "  URL: https://$DOMAIN"
    echo ""
    echo "Próximos passos:"
    echo "  1. Atualize seu .env com o novo domínio"
    echo "  2. Configure webhooks com URL HTTPS"
    echo "  3. Teste todas as integrações"
    echo ""
    echo "Para verificar status do certificado:"
    echo "  certbot certificates"
    echo ""
    echo "Para renovar manualmente:"
    echo "  certbot renew"
    echo ""
    
    # Doação
    echo -e "${MAGENTA}┌───────────────────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${MAGENTA}│${NC}   ${WHITE}💝 Gostou do OmniFlow? Apoie o projeto!${NC}"
    echo -e "${MAGENTA}│${NC}   ${CYAN}🔑 Pix: ${WHITE}$PIX_KEY${NC} (CPF)"
    echo -e "${MAGENTA}└───────────────────────────────────────────────────────────────────────────┘${NC}"
    echo ""
}

# Run main with all arguments
main "$@"
