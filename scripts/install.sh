#!/bin/bash
# ============================================================================
# OmniFlow Connect Pay - Bootstrap Installer v8.3.0
# Copyright 2024-2026 - Todos os direitos reservados
# ============================================================================

# IMPORTANTE: NÃO usar set -e
VERSION="8.3.0"
REPO_URL="https://raw.githubusercontent.com/aginfranco/omniflow-connect-pay/main"
INSTALL_SCRIPT="scripts/auto-install.sh"
TMP_FILE="/tmp/omniflow-install.sh"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

tput init 2>/dev/null || true

show_license_warning() {
    clear
    echo ""
    echo -e "    ${RED}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}          ${YELLOW}⚠️  AVISO LEGAL - LEIA COM ATENÇÃO ⚠️${NC}               ${RED}║${NC}"
    echo -e "    ${RED}╠══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${RED}║${NC}  Este software é ${WHITE}PROPRIETÁRIO${NC} e protegido pela ${CYAN}Lei 9.609/98${NC}     ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Violações: multas até 3.000 salários + detenção 6m-2a          ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  © 2024-2026 OmniFlow Connect Pay - Todos os direitos reservados ${RED}║${NC}"
    echo -e "    ${RED}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

show_donation() {
    echo ""
    echo -e "    ${GREEN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}              ${YELLOW}💝 APOIE O PROJETO OMNIFLOW 💝${NC}                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠══════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}PIX (CPF):${NC} ${WHITE}04646947285${NC}                                       ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}█▀▀▀▀▀█ ▄▄▄▄▄ █▀▀▀▀▀█${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}█ ███ █ █▄█▄█ █ ███ █${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}█ ▀▀▀ █ ▀▄▄▄▀ █ ▀▀▀ █${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}         ${WHITE}▀▀▀▀▀▀▀ █ ▀ █ ▀▀▀▀▀▀▀${NC}                               ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

print_banner() {
    clear
    echo ""
    echo -e "    ${CYAN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE}  ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE} ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}   ${WHITE}  ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝ ${NC}  ${CYAN}║${NC}"
    echo -e "    ${CYAN}║${NC}              ${GREEN}★★★ CONNECT PAY - v$VERSION ★★★${NC}                    ${CYAN}║${NC}"
    echo -e "    ${CYAN}╚══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

check_root() {
    if [ "$(id -u)" -ne 0 ]; then
        echo -e "    ${RED}✗${NC} Execute como root: sudo bash $0"
        exit 1
    fi
    echo -e "    ${GREEN}✓${NC} Executando como root"
}

download_installer() {
    echo -e "    ${CYAN}▶${NC} Baixando instalador..."
    
    local max_retries=3
    local retry=0
    
    while [ $retry -lt $max_retries ]; do
        if command -v curl &>/dev/null; then
            curl -fsSL "$REPO_URL/$INSTALL_SCRIPT" -o "$TMP_FILE" 2>/dev/null && [ -s "$TMP_FILE" ] && break
        elif command -v wget &>/dev/null; then
            wget -q "$REPO_URL/$INSTALL_SCRIPT" -O "$TMP_FILE" 2>/dev/null && [ -s "$TMP_FILE" ] && break
        fi
        retry=$((retry + 1))
        sleep 2
    done
    
    if [ ! -s "$TMP_FILE" ]; then
        echo -e "    ${RED}✗${NC} Falha ao baixar instalador"
        echo -e "    ${YELLOW}!${NC} Tente manualmente:"
        echo "        git clone https://github.com/aginfranco/omniflow-connect-pay.git /opt/omniflow"
        echo "        cd /opt/omniflow && sudo bash scripts/auto-install.sh"
        exit 1
    fi
    
    echo -e "    ${GREEN}✓${NC} Instalador baixado"
}

main() {
    print_banner
    show_license_warning
    show_donation
    sleep 3
    
    print_banner
    check_root
    
    # Verificar reboot pendente
    if [ -f /var/run/reboot-required ]; then
        echo -e "    ${RED}✗${NC} Sistema precisa ser reiniciado!"
        echo -e "    ${YELLOW}!${NC} Execute: sudo reboot"
        exit 1
    fi
    echo -e "    ${GREEN}✓${NC} Nenhuma reinicialização pendente"
    
    # Instalar curl/wget se necessário
    if ! command -v curl &>/dev/null && ! command -v wget &>/dev/null; then
        echo -e "    ${CYAN}▶${NC} Instalando dependências..."
        export DEBIAN_FRONTEND=noninteractive
        apt-get update -y &>/dev/null && apt-get install -y curl &>/dev/null || \
        yum install -y curl &>/dev/null || true
    fi
    
    download_installer
    
    chmod +x "$TMP_FILE"
    exec bash "$TMP_FILE" "$@"
}

main "$@"
