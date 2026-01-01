#!/bin/bash
#===============================================================================
# OmniFlow Connect Pay - Bootstrap v8.2.0
# Script de inicialização que baixa e executa o instalador principal
# Copyright © 2024-2026 - Todos os direitos reservados
#===============================================================================

set -e

# Configuração
VERSION="8.2.0"
REPO_URL="https://raw.githubusercontent.com/aginfranco/omniflow-connect-pay/main"
INSTALLER_SCRIPT="scripts/auto-install.sh"
TEMP_FILE="/tmp/omniflow-install-$$.sh"
MAX_RETRIES=3

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

#===============================================================================
# AVISO LEGAL
#===============================================================================

show_license_warning() {
    echo -e "\n    ${RED}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${RED}║${NC}                   ${WHITE}AVISO LEGAL IMPORTANTE${NC}                       ${RED}║${NC}"
    echo -e "    ${RED}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${RED}║${NC}  Este software é protegido por direitos autorais.             ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${YELLOW}É PROIBIDO:${NC}                                                  ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Uso comercial sem licença válida                            ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Distribuição não autorizada (pirataria)                     ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  • Modificação para remoção de créditos                        ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  Violações sujeitas à Lei 9.609/98.                            ${RED}║${NC}"
    echo -e "    ${RED}║${NC}  ${WHITE}Copyright © 2024-2026 - Todos os direitos reservados${NC}          ${RED}║${NC}"
    echo -e "    ${RED}╚════════════════════════════════════════════════════════════════╝${NC}\n"
}

show_donation() {
    echo -e "\n    ${GREEN}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "    ${GREEN}║${NC}                   ${WHITE}APOIE O PROJETO OMNIFLOW${NC}                     ${GREEN}║${NC}"
    echo -e "    ${GREEN}╠════════════════════════════════════════════════════════════════╣${NC}"
    echo -e "    ${GREEN}║${NC}  ${CYAN}PIX (CPF): 04646947285${NC}                                        ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █▀▀▀▀▀█ ▄▄▄▄▄ █▀▀▀▀▀█                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █ ███ █ █▄▄▄█ █ ███ █                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       █ ▀▀▀ █ ▀▀▀▀▀ █ ▀▀▀ █                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       ▀▀▀▀▀▀▀ █ █ █ ▀▀▀▀▀▀▀                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}       ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀                                    ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}                                                                ${GREEN}║${NC}"
    echo -e "    ${GREEN}║${NC}  ${YELLOW}Qualquer valor ajuda!${NC}                                        ${GREEN}║${NC}"
    echo -e "    ${GREEN}╚════════════════════════════════════════════════════════════════╝${NC}\n"
}

#===============================================================================
# FUNÇÕES
#===============================================================================

print_banner() {
    clear
    echo -e "${CYAN}"
    echo '    ╔═══════════════════════════════════════════════════════════════╗'
    echo '    ║     ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗  ║'
    echo '    ║    ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗ ║'
    echo '    ║    ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║ ║'
    echo '    ║    ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║ ║'
    echo '    ║    ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝ ║'
    echo '    ║     ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ║'
    echo '    ║              CONNECT PAY - Bootstrap v8.2.0                   ║'
    echo '    ╚═══════════════════════════════════════════════════════════════╝'
    echo -e "${NC}\n"
}

check_root() {
    if [ "$EUID" -ne 0 ]; then
        echo -e "    ${RED}✗${NC} Execute como root: ${YELLOW}sudo bash $0${NC}"
        exit 1
    fi
}

download_with_retry() {
    local url="$1"
    local output="$2"
    local attempt=1
    
    while [ $attempt -le $MAX_RETRIES ]; do
        echo -e "    ${CYAN}▶${NC} Baixando instalador (tentativa $attempt/$MAX_RETRIES)..."
        
        if command -v curl &>/dev/null; then
            if curl -fsSL --connect-timeout 30 --max-time 120 "$url" -o "$output" 2>/dev/null; then
                return 0
            fi
        elif command -v wget &>/dev/null; then
            if wget -q --timeout=30 "$url" -O "$output" 2>/dev/null; then
                return 0
            fi
        else
            echo -e "    ${RED}✗${NC} Nem curl nem wget disponíveis"
            exit 1
        fi
        
        attempt=$((attempt + 1))
        [ $attempt -le $MAX_RETRIES ] && sleep 2
    done
    
    return 1
}

show_manual_instructions() {
    echo ""
    echo -e "    ${YELLOW}Instalação manual:${NC}"
    echo ""
    echo -e "    ${WHITE}1.${NC} Clone o repositório:"
    echo -e "       ${CYAN}git clone https://github.com/aginfranco/omniflow-connect-pay.git${NC}"
    echo ""
    echo -e "    ${WHITE}2.${NC} Execute o instalador:"
    echo -e "       ${CYAN}cd omniflow-connect-pay${NC}"
    echo -e "       ${CYAN}sudo bash scripts/auto-install.sh${NC}"
    echo ""
}

cleanup() {
    rm -f "$TEMP_FILE" 2>/dev/null
}

#===============================================================================
# MAIN
#===============================================================================

main() {
    trap cleanup EXIT
    
    print_banner
    show_license_warning
    show_donation
    
    check_root
    
    echo -e "    ${WHITE}Iniciando instalação do OmniFlow Connect Pay v$VERSION${NC}\n"
    
    if download_with_retry "$REPO_URL/$INSTALLER_SCRIPT" "$TEMP_FILE"; then
        if [ -s "$TEMP_FILE" ]; then
            echo -e "    ${GREEN}✓${NC} Instalador baixado com sucesso"
            echo ""
            
            chmod +x "$TEMP_FILE"
            
            exec bash "$TEMP_FILE" "$@"
        else
            echo -e "    ${RED}✗${NC} Arquivo baixado está vazio"
            show_manual_instructions
            exit 1
        fi
    else
        echo -e "    ${RED}✗${NC} Falha ao baixar instalador"
        show_manual_instructions
        exit 1
    fi
}

main "$@"
