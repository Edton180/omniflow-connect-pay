#!/bin/bash
# ============================================================================
# OmniFlow Connect Pay - One-Liner Bootstrap v8.3.0
# Copyright 2024-2026 - Todos os direitos reservados
# Uso: curl -fsSL URL | sudo bash
# ============================================================================

# IMPORTANTE: NÃO usar set -e
VERSION="8.3.0"
REPO_URL="https://raw.githubusercontent.com/aginfranco/omniflow-connect-pay/main"
INSTALL_SCRIPT="scripts/auto-install.sh"
TMP_FILE="/tmp/omniflow-auto-install.sh"
MAX_RETRIES=3

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

tput init 2>/dev/null || true

show_license_warning() {
    echo ""
    echo -e "    ${RED}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}          ${YELLOW}⚠️  AVISO LEGAL - Lei 9.609/98 ⚠️${NC}                     ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Software proprietário. Pirataria é crime.                       ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  © 2024-2026 OmniFlow Connect Pay - Todos os direitos reservados ${RED}║${NC}"
    echo -e "    ${RED}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_donation() {
    echo ""
    echo -e "    ${GREEN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}  ${YELLOW}💝 APOIE:${NC} ${CYAN}PIX (CPF):${NC} ${WHITE}046.469.472-85${NC}                           ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

print_banner() {
    clear
    echo ""
    echo -e "    ${CYAN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${CYAN}║${NC}              ${WHITE}OmniFlow Connect Pay v$VERSION${NC}                       ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}          ${GREEN}★★★ Instalador Automático ★★★${NC}                        ${CYAN}║${NC}"
    echo -e "    ${CYAN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

check_root() {
    if [ "$(id -u)" -ne 0 ]; then
        echo -e "    ${RED}✗${NC} Execute como root: curl ... | sudo bash"
        exit 1
    fi
    echo -e "    ${GREEN}✓${NC} Executando como root"
}

download_with_retry() {
    local retry=0
    while [ $retry -lt $MAX_RETRIES ]; do
        echo -e "    ${CYAN}▶${NC} Baixando instalador (tentativa $((retry+1))/$MAX_RETRIES)..."
        
        if command -v curl &>/dev/null; then
            curl -fsSL "$REPO_URL/$INSTALL_SCRIPT" -o "$TMP_FILE" 2>/dev/null && [ -s "$TMP_FILE" ] && return 0
        elif command -v wget &>/dev/null; then
            wget -q "$REPO_URL/$INSTALL_SCRIPT" -O "$TMP_FILE" 2>/dev/null && [ -s "$TMP_FILE" ] && return 0
        fi
        
        retry=$((retry + 1))
        [ $retry -lt $MAX_RETRIES ] && sleep 3
    done
    
    return 1
}

show_manual_instructions() {
    echo ""
    echo -e "    ${YELLOW}!${NC} Instalação manual:"
    echo "        git clone https://github.com/aginfranco/omniflow-connect-pay.git /opt/omniflow"
    echo "        cd /opt/omniflow"
    echo "        sudo bash scripts/auto-install.sh"
    echo ""
}

cleanup() {
    rm -f "$TMP_FILE" 2>/dev/null || true
}

main() {
    trap cleanup EXIT
    
    print_banner
    show_license_warning
    show_donation
    
    check_root
    
    # Verificar reboot pendente
    if [ -f /var/run/reboot-required ]; then
        echo -e "    ${RED}✗${NC} Reinicialização necessária. Execute: sudo reboot"
        exit 1
    fi
    echo -e "    ${GREEN}✓${NC} Nenhuma reinicialização pendente"
    
    # Garantir curl ou wget
    if ! command -v curl &>/dev/null && ! command -v wget &>/dev/null; then
        echo -e "    ${CYAN}▶${NC} Instalando curl..."
        export DEBIAN_FRONTEND=noninteractive
        apt-get update -y &>/dev/null && apt-get install -y curl &>/dev/null || \
        yum install -y curl &>/dev/null || true
    fi
    
    # Baixar instalador
    if download_with_retry; then
        echo -e "    ${GREEN}✓${NC} Instalador baixado"
        chmod +x "$TMP_FILE"
        echo -e "    ${CYAN}▶${NC} Iniciando instalação..."
        exec bash "$TMP_FILE" "$@"
    else
        echo -e "    ${RED}✗${NC} Falha no download"
        show_manual_instructions
        exit 1
    fi
}

main "$@"
