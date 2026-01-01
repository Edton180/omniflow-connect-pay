#!/bin/bash

#######################################################################################
#                                                                                     #
#   ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ██╗    ██╗               #
#  ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗██║    ██║               #
#  ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║██║ █╗ ██║               #
#  ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║██║███╗██║               #
#  ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝╚███╔███╔╝               #
#   ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝                #
#                                                                                     #
#   Bootstrap Script v7.0.0 - Instalador Automático                                   #
#   Copyright © 2024-2026 - Todos os direitos reservados                              #
#                                                                                     #
#   Uso: curl -sSL URL/bootstrap.sh | sudo bash                                       #
#                                                                                     #
#######################################################################################

# NÃO usar set -e pois causa problemas com comandos que falham
# set -e  # REMOVIDO

REPO_URL="https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main"
INSTALL_SCRIPT="scripts/auto-install.sh"
TEMP_FILE="/tmp/omniflow-install-$$.sh"
MAX_RETRIES=3

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'

echo ""
echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   ${WHITE}██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ██╗    ██╗${NC}    ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   ${WHITE}██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗██║    ██║${NC}   ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   ${WHITE}██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║██║ █╗ ██║${NC}   ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   ${WHITE}██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║██║███╗██║${NC}   ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   ${WHITE}╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝╚███╔███╔╝${NC}   ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   ${WHITE} ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝ ${NC}   ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}             ${GREEN}Bootstrap Installer v7.0.0${NC}                                   ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}             ${YELLOW}Sistema de Atendimento Multicanal${NC}                            ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}                                                                           ${CYAN}║${NC}"
echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
echo ""

# Verificar root
if [ "$EUID" -ne 0 ]; then 
    echo -e "${RED}✗ Execute como root: curl ... | sudo bash${NC}"
    exit 1
fi

echo -e "${GREEN}✓${NC} Executando como root"

# Função para baixar com retry
download_with_retry() {
    local url=$1
    local output=$2
    local attempt=1
    
    while [ $attempt -le $MAX_RETRIES ]; do
        echo -e "${BLUE}▶${NC} Tentativa $attempt de $MAX_RETRIES..."
        
        if command -v curl &> /dev/null; then
            if curl -fsSL --connect-timeout 30 --max-time 120 "$url" -o "$output" 2>/dev/null; then
                return 0
            fi
        elif command -v wget &> /dev/null; then
            if wget -q --timeout=30 "$url" -O "$output" 2>/dev/null; then
                return 0
            fi
        else
            echo -e "${RED}✗ Instale curl ou wget primeiro${NC}"
            echo ""
            echo -e "${YELLOW}Ubuntu/Debian:${NC} sudo apt-get install curl"
            echo -e "${YELLOW}CentOS/RHEL:${NC}   sudo yum install curl"
            echo ""
            exit 1
        fi
        
        if [ $attempt -lt $MAX_RETRIES ]; then
            echo -e "${YELLOW}⚠ Falhou. Tentando novamente em 3 segundos...${NC}"
            sleep 3
        fi
        
        ((attempt++))
    done
    
    return 1
}

echo -e "${BLUE}▶${NC} Baixando instalador principal..."

# Tentar baixar
if download_with_retry "${REPO_URL}/${INSTALL_SCRIPT}" "$TEMP_FILE"; then
    # Verificar se arquivo foi baixado e não está vazio
    if [ -s "$TEMP_FILE" ]; then
        chmod +x "$TEMP_FILE"
        echo -e "${GREEN}✓${NC} Instalador baixado com sucesso"
        echo ""
        
        # Executar instalador
        exec bash "$TEMP_FILE" "$@"
    else
        echo -e "${RED}✗ Arquivo baixado está vazio${NC}"
        rm -f "$TEMP_FILE"
    fi
else
    echo -e "${RED}✗ Falha ao baixar o instalador após $MAX_RETRIES tentativas${NC}"
    rm -f "$TEMP_FILE" 2>/dev/null
fi

# Se chegou aqui, falhou - mostrar alternativas
echo ""
echo -e "${YELLOW}╔═══════════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${YELLOW}║                        INSTALAÇÃO MANUAL                                  ║${NC}"
echo -e "${YELLOW}╠═══════════════════════════════════════════════════════════════════════════╣${NC}"
echo -e "${YELLOW}║${NC}                                                                           ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}  Se o download automático falhou, siga estes passos:                      ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}                                                                           ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}  ${WHITE}1.${NC} Clone o repositório manualmente:                                     ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}     ${CYAN}git clone https://github.com/Edton180/omniflow-connect-pay.git${NC}       ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}                                                                           ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}  ${WHITE}2.${NC} Entre no diretório:                                                  ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}     ${CYAN}cd omniflow-connect-pay${NC}                                               ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}                                                                           ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}  ${WHITE}3.${NC} Execute o instalador:                                                ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}     ${CYAN}sudo bash scripts/auto-install.sh${NC}                                     ${YELLOW}║${NC}"
echo -e "${YELLOW}║${NC}                                                                           ${YELLOW}║${NC}"
echo -e "${YELLOW}╚═══════════════════════════════════════════════════════════════════════════╝${NC}"
echo ""

exit 1
