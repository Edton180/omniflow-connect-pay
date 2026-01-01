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
#   Bootstrap Script v5.0.0 - Instalador Automático                                   #
#   Copyright © 2024-2026 - Todos os direitos reservados                              #
#                                                                                     #
#   Uso: curl -sSL URL/bootstrap.sh | sudo bash                                       #
#                                                                                     #
#######################################################################################

set -e

REPO_URL="https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main"
INSTALL_SCRIPT="scripts/auto-install.sh"
TEMP_FILE="/tmp/omniflow-install-$$.sh"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

echo ""
echo -e "${BLUE}╔═══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║           OmniFlow - Bootstrap Installer                      ║${NC}"
echo -e "${BLUE}╚═══════════════════════════════════════════════════════════════╝${NC}"
echo ""

# Verificar root
if [ "$EUID" -ne 0 ]; then 
    echo -e "${RED}✗ Execute como root: curl ... | sudo bash${NC}"
    exit 1
fi

echo -e "${GREEN}▶ Baixando instalador...${NC}"

# Baixar script principal
if command -v curl &> /dev/null; then
    curl -fsSL "${REPO_URL}/${INSTALL_SCRIPT}" -o "$TEMP_FILE"
elif command -v wget &> /dev/null; then
    wget -q "${REPO_URL}/${INSTALL_SCRIPT}" -O "$TEMP_FILE"
else
    echo -e "${RED}✗ Instale curl ou wget primeiro${NC}"
    exit 1
fi

# Verificar download
if [ ! -s "$TEMP_FILE" ]; then
    echo -e "${RED}✗ Falha ao baixar o instalador${NC}"
    rm -f "$TEMP_FILE"
    exit 1
fi

chmod +x "$TEMP_FILE"

echo -e "${GREEN}✓ Instalador baixado com sucesso${NC}"
echo ""

# Executar instalador
exec bash "$TEMP_FILE" "$@"
