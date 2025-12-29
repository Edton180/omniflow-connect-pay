#!/bin/bash

# =============================================================================
# OmniFlow SSL/HTTPS Setup Script
# Standalone script for configuring Let's Encrypt SSL certificates
# =============================================================================

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

print_success() { echo -e "${GREEN}✓${NC} $1"; }
print_error() { echo -e "${RED}✗${NC} $1"; }
print_warning() { echo -e "${YELLOW}!${NC} $1"; }
print_info() { echo -e "${BLUE}ℹ${NC} $1"; }
print_step() { echo -e "\n${BLUE}==>${NC} $1"; }

# =============================================================================
# Check Requirements
# =============================================================================

check_requirements() {
    print_step "Checking requirements..."
    
    # Check if running as root
    if [ "$EUID" -ne 0 ]; then
        print_error "Please run as root (sudo)"
        exit 1
    fi
    
    # Check if domain is provided
    if [ -z "$1" ]; then
        print_error "Domain not provided"
        echo ""
        echo "Usage: $0 <domain> [email]"
        echo "Example: $0 app.example.com admin@example.com"
        exit 1
    fi
    
    DOMAIN=$1
    EMAIL=${2:-"admin@$DOMAIN"}
    
    print_success "Domain: $DOMAIN"
    print_success "Email: $EMAIL"
    
    # Check DNS
    print_info "Checking DNS resolution..."
    if ! host "$DOMAIN" > /dev/null 2>&1; then
        print_warning "DNS for $DOMAIN not found. Make sure DNS is configured correctly."
        read -p "Continue anyway? (y/n): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            exit 1
        fi
    else
        print_success "DNS resolution OK"
    fi
    
    # Check if port 80 is available
    if netstat -tuln 2>/dev/null | grep -q ":80 "; then
        print_info "Port 80 is in use. Will use webroot method."
        USE_WEBROOT=true
    else
        print_info "Port 80 is available. Will use standalone method."
        USE_WEBROOT=false
    fi
}

# =============================================================================
# Install Certbot
# =============================================================================

install_certbot() {
    print_step "Installing Certbot..."
    
    # Detect OS
    if [ -f /etc/debian_version ]; then
        # Debian/Ubuntu
        apt-get update -qq
        apt-get install -y certbot python3-certbot-nginx 2>/dev/null || apt-get install -y certbot
        print_success "Certbot installed (Debian/Ubuntu)"
        
    elif [ -f /etc/redhat-release ]; then
        # CentOS/RHEL
        if command -v dnf &> /dev/null; then
            dnf install -y certbot python3-certbot-nginx 2>/dev/null || dnf install -y certbot
        else
            yum install -y certbot python3-certbot-nginx 2>/dev/null || yum install -y certbot
        fi
        print_success "Certbot installed (CentOS/RHEL)"
        
    elif [ -f /etc/alpine-release ]; then
        # Alpine
        apk add --no-cache certbot certbot-nginx
        print_success "Certbot installed (Alpine)"
        
    else
        print_error "Unsupported operating system"
        exit 1
    fi
}

# =============================================================================
# Obtain Certificate
# =============================================================================

obtain_certificate() {
    print_step "Obtaining SSL certificate for $DOMAIN..."
    
    # Create webroot directory if using webroot method
    if [ "$USE_WEBROOT" = true ]; then
        WEBROOT="/var/www/html"
        mkdir -p "$WEBROOT/.well-known/acme-challenge"
        
        # Try with nginx plugin first
        if command -v nginx &> /dev/null; then
            print_info "Using nginx plugin..."
            if certbot --nginx -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive --redirect; then
                print_success "Certificate obtained with nginx plugin"
                return 0
            fi
        fi
        
        # Fallback to webroot
        print_info "Using webroot method..."
        if certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive; then
            print_success "Certificate obtained with webroot method"
            return 0
        fi
    else
        # Standalone method (port 80 must be free)
        print_info "Using standalone method..."
        if certbot certonly --standalone -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive; then
            print_success "Certificate obtained with standalone method"
            return 0
        fi
    fi
    
    print_error "Failed to obtain certificate"
    print_info "Common issues:"
    echo "  1. DNS not pointing to this server"
    echo "  2. Port 80 blocked by firewall"
    echo "  3. Too many certificate requests (rate limit)"
    exit 1
}

# =============================================================================
# Configure Nginx
# =============================================================================

configure_nginx() {
    print_step "Configuring Nginx for HTTPS..."
    
    NGINX_CONF="/etc/nginx/sites-available/$DOMAIN"
    NGINX_ENABLED="/etc/nginx/sites-enabled/$DOMAIN"
    
    # Check if nginx is installed
    if ! command -v nginx &> /dev/null; then
        print_warning "Nginx not installed. Skipping nginx configuration."
        print_info "You can manually configure your web server using:"
        echo "  Certificate: /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
        echo "  Private Key: /etc/letsencrypt/live/$DOMAIN/privkey.pem"
        return
    fi
    
    # Backup existing config
    if [ -f "$NGINX_CONF" ]; then
        cp "$NGINX_CONF" "$NGINX_CONF.backup.$(date +%Y%m%d%H%M%S)"
        print_info "Existing config backed up"
    fi
    
    # Create nginx configuration
    cat > "$NGINX_CONF" << EOF
# OmniFlow HTTPS Configuration for $DOMAIN
# Generated by setup-ssl.sh on $(date)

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
    
    # HSTS (comment out if testing)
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
        print_success "Nginx configuration valid"
        
        # Reload nginx
        systemctl reload nginx 2>/dev/null || nginx -s reload
        print_success "Nginx reloaded"
    else
        print_error "Nginx configuration test failed"
        print_info "Please check: $NGINX_CONF"
        exit 1
    fi
}

# =============================================================================
# Setup Auto-Renewal
# =============================================================================

setup_renewal() {
    print_step "Setting up automatic renewal..."
    
    # Certbot typically sets up auto-renewal via systemd timer or cron
    # Check if systemd timer is available
    if systemctl list-timers | grep -q certbot; then
        print_success "Systemd timer already configured"
        systemctl enable certbot.timer 2>/dev/null || true
        systemctl start certbot.timer 2>/dev/null || true
    else
        # Setup cron job as fallback
        CRON_CMD="0 0,12 * * * root certbot renew --quiet --post-hook 'systemctl reload nginx'"
        
        if ! grep -q "certbot renew" /etc/crontab 2>/dev/null; then
            echo "$CRON_CMD" >> /etc/crontab
            print_success "Cron job added for auto-renewal"
        else
            print_info "Cron job already exists"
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
    print_success "Renewal hook created"
    
    # Test renewal
    print_info "Testing renewal process (dry run)..."
    if certbot renew --dry-run 2>/dev/null; then
        print_success "Renewal test passed"
    else
        print_warning "Renewal test had issues - certificates will still work"
    fi
}

# =============================================================================
# Verify Installation
# =============================================================================

verify_installation() {
    print_step "Verifying SSL installation..."
    
    # Wait for nginx to reload
    sleep 2
    
    # Test HTTPS connection
    print_info "Testing HTTPS connection..."
    if curl -sI "https://$DOMAIN" 2>/dev/null | head -1 | grep -q "200\|301\|302"; then
        print_success "HTTPS is working!"
    else
        print_warning "Could not verify HTTPS - may take a moment to propagate"
    fi
    
    # Check certificate details
    print_info "Certificate information:"
    echo ""
    openssl s_client -connect "$DOMAIN:443" -servername "$DOMAIN" </dev/null 2>/dev/null | openssl x509 -noout -dates -issuer 2>/dev/null | while read line; do
        echo "  $line"
    done
    echo ""
    
    # Show certificate files
    print_info "Certificate files:"
    echo "  Certificate: /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
    echo "  Private Key: /etc/letsencrypt/live/$DOMAIN/privkey.pem"
    echo "  Chain:       /etc/letsencrypt/live/$DOMAIN/chain.pem"
}

# =============================================================================
# Main
# =============================================================================

main() {
    echo ""
    echo "=============================================="
    echo "   OmniFlow SSL/HTTPS Setup Script"
    echo "=============================================="
    echo ""
    
    check_requirements "$@"
    install_certbot
    obtain_certificate
    configure_nginx
    setup_renewal
    verify_installation
    
    echo ""
    echo "=============================================="
    echo -e "   ${GREEN}SSL Setup Complete!${NC}"
    echo "=============================================="
    echo ""
    echo "Your OmniFlow is now secured with HTTPS:"
    echo "  URL: https://$DOMAIN"
    echo ""
    echo "Next steps:"
    echo "  1. Update your .env with the new domain"
    echo "  2. Configure webhooks with HTTPS URL"
    echo "  3. Test all integrations"
    echo ""
    echo "To check certificate status:"
    echo "  certbot certificates"
    echo ""
    echo "To manually renew:"
    echo "  certbot renew"
    echo ""
}

# Run main with all arguments
main "$@"
