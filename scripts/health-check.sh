#!/bin/bash

# ╔══════════════════════════════════════════════════════════════════════════════╗
# ║                    OmniFlow Health Check Script v9.6.0                       ║
# ║              Verifica se todos os componentes estão funcionando              ║
# ╚══════════════════════════════════════════════════════════════════════════════╝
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
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Variáveis
VERSION="9.6.0"
APP_DIR="${OMNIFLOW_DIR:-/opt/omniflow}"

print_check() { echo -e "${YELLOW}[CHECK]${NC} $1"; }
print_ok() { echo -e "${GREEN}[OK]${NC} $1"; }
print_fail() { echo -e "${RED}[FAIL]${NC} $1"; }
print_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
print_info() { echo -e "${BLUE}[INFO]${NC} $1"; }

ERRORS=0
WARNINGS=0

echo ""
echo -e "${CYAN}══════════════════════════════════════════════════════════════════════════════${NC}"
echo -e "${CYAN}                    OmniFlow Health Check v$VERSION                            ${NC}"
echo -e "${CYAN}══════════════════════════════════════════════════════════════════════════════${NC}"
echo ""

# Verificar reboot pendente
print_check "Reboot pendente..."
if [ -f /var/run/reboot-required ]; then
    print_warn "Sistema precisa reiniciar"
    ((WARNINGS++))
else
    print_ok "Nenhum reboot pendente"
fi

# Check Docker
print_check "Serviço Docker..."
if systemctl is-active --quiet docker 2>/dev/null; then
    print_ok "Docker está rodando"
else
    if docker info &> /dev/null; then
        print_ok "Docker está rodando (não-systemd)"
    else
        print_fail "Docker não está rodando"
        ((ERRORS++))
    fi
fi

# Check Docker containers
print_check "Container OmniFlow..."
if docker ps 2>/dev/null | grep -q omniflow; then
    print_ok "Container está rodando"
else
    print_warn "Container OmniFlow não encontrado"
    ((WARNINGS++))
fi

# Check PM2
print_check "PM2..."
if command -v pm2 &> /dev/null; then
    PM2_STATUS=$(pm2 list 2>/dev/null | grep -c "online" || echo "0")
    if [ "$PM2_STATUS" -gt 0 ]; then
        print_ok "PM2 rodando com $PM2_STATUS processo(s) online"
    else
        print_warn "PM2 instalado mas sem processos online"
        ((WARNINGS++))
    fi
else
    print_info "PM2 não instalado"
fi

# Check ecosystem.config.js
print_check "Configuração PM2..."
if [ -f "$APP_DIR/ecosystem.config.js" ]; then
    print_ok "ecosystem.config.js encontrado"
else
    print_info "ecosystem.config.js não encontrado"
fi

# Check Node.js version
print_check "Node.js..."
if command -v node &> /dev/null; then
    NODE_VERSION=$(node -v)
    NODE_MAJOR=$(echo "$NODE_VERSION" | cut -d'v' -f2 | cut -d'.' -f1)
    if [ "$NODE_MAJOR" -ge 20 ]; then
        print_ok "Node.js $NODE_VERSION (recomendado)"
    elif [ "$NODE_MAJOR" -ge 18 ]; then
        print_warn "Node.js $NODE_VERSION (recomendado v20+)"
        ((WARNINGS++))
    else
        print_fail "Node.js $NODE_VERSION muito antigo (mínimo v18)"
        ((ERRORS++))
    fi
else
    print_info "Node.js não instalado"
fi

# Check HTTP response
print_check "Resposta HTTP..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost 2>/dev/null || echo "000")
if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "301" ] || [ "$HTTP_CODE" = "302" ]; then
    print_ok "HTTP respondendo ($HTTP_CODE)"
else
    print_fail "HTTP não responde (código: $HTTP_CODE)"
    ((ERRORS++))
fi

# Check Nginx
print_check "Nginx..."
if command -v nginx &> /dev/null; then
    if systemctl is-active --quiet nginx 2>/dev/null; then
        print_ok "Nginx está rodando"
    else
        print_fail "Nginx não está rodando"
        ((ERRORS++))
    fi
else
    print_info "Nginx não instalado"
fi

# Check SSL (if configured)
print_check "Certificado SSL..."
if [ -d /etc/letsencrypt/live/ ]; then
    for dir in /etc/letsencrypt/live/*/; do
        if [ -f "${dir}fullchain.pem" ]; then
            EXPIRY=$(openssl x509 -enddate -noout -in "${dir}fullchain.pem" 2>/dev/null | cut -d= -f2)
            if [ -n "$EXPIRY" ]; then
                print_ok "SSL válido até: $EXPIRY"
            fi
        fi
    done
else
    print_info "SSL não configurado"
fi

# Check disk space
print_check "Espaço em disco..."
DISK_USAGE=$(df -h / | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$DISK_USAGE" -lt 80 ]; then
    print_ok "Uso do disco: ${DISK_USAGE}%"
elif [ "$DISK_USAGE" -lt 90 ]; then
    print_warn "Uso do disco alto: ${DISK_USAGE}%"
    ((WARNINGS++))
else
    print_fail "Uso do disco crítico: ${DISK_USAGE}%"
    ((ERRORS++))
fi

# Check memory
print_check "Uso de memória..."
MEM_USAGE=$(free 2>/dev/null | grep Mem | awk '{print int($3/$2 * 100)}')
if [ -n "$MEM_USAGE" ]; then
    if [ "$MEM_USAGE" -lt 80 ]; then
        print_ok "Uso de memória: ${MEM_USAGE}%"
    elif [ "$MEM_USAGE" -lt 90 ]; then
        print_warn "Uso de memória alto: ${MEM_USAGE}%"
        ((WARNINGS++))
    else
        print_fail "Uso de memória crítico: ${MEM_USAGE}%"
        ((ERRORS++))
    fi
else
    print_info "Não foi possível verificar memória"
fi

# Check firewall
print_check "Firewall..."
if command -v ufw &> /dev/null && ufw status 2>/dev/null | grep -q "active"; then
    print_ok "UFW firewall ativo"
elif command -v firewall-cmd &> /dev/null && firewall-cmd --state 2>/dev/null | grep -q "running"; then
    print_ok "Firewalld ativo"
else
    print_warn "Nenhum firewall detectado"
    ((WARNINGS++))
fi

# Check OmniFlow app directory
print_check "Diretório da aplicação..."
if [ -d "$APP_DIR" ]; then
    print_ok "Diretório existe: $APP_DIR"
    
    # Check important files
    if [ -f "$APP_DIR/package.json" ]; then
        print_ok "package.json encontrado"
    else
        print_fail "package.json não encontrado"
        ((ERRORS++))
    fi
    
    if [ -d "$APP_DIR/dist" ]; then
        print_ok "Build (dist/) encontrado"
    else
        print_warn "Build (dist/) não encontrado"
        ((WARNINGS++))
    fi
    
    if [ -f "$APP_DIR/.env" ]; then
        print_ok ".env encontrado"
    else
        print_warn ".env não encontrado"
        ((WARNINGS++))
    fi
else
    print_fail "Diretório não existe: $APP_DIR"
    ((ERRORS++))
fi

# Check logs directory
print_check "Diretório de logs..."
if [ -d "/var/log/omniflow" ]; then
    print_ok "Logs em /var/log/omniflow"
else
    print_info "Diretório de logs não configurado"
fi

echo ""
echo -e "${CYAN}══════════════════════════════════════════════════════════════════════════════${NC}"

if [ $ERRORS -eq 0 ] && [ $WARNINGS -eq 0 ]; then
    echo -e "${GREEN}                        ✅ Todos os checks passaram!                          ${NC}"
    exit 0
elif [ $ERRORS -eq 0 ]; then
    echo -e "${YELLOW}                    ⚠ $WARNINGS aviso(s), mas sistema funcional                ${NC}"
    exit 0
else
    echo -e "${RED}                      ❌ $ERRORS erro(s) e $WARNINGS aviso(s)                    ${NC}"
    echo ""
    echo -e "   ${YELLOW}Dica:${NC} Execute ${WHITE}omniflow-diagnose${NC} para mais detalhes"
    exit 1
fi
