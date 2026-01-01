#!/bin/bash

# ╔══════════════════════════════════════════════════════════════════════════════╗
# ║              OmniFlow Setup Permissions Script v8.3.0                        ║
# ║              Configura permissões corretas para todos os scripts             ║
# ╚══════════════════════════════════════════════════════════════════════════════╝
#
# Autor: Edton180
# Copyright: 2024-2026 OmniFlow
# Licença: MIT
#

# Reset de cores
tput init 2>/dev/null || true

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

VERSION="8.3.0"

echo ""
echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════════════${NC}"
echo -e "${CYAN}              OmniFlow Setup Permissions v$VERSION${NC}"
echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════════════${NC}"
echo ""

echo -e "${YELLOW}Configurando permissões para scripts do OmniFlow...${NC}"
echo ""

# Scripts principais
SCRIPTS=(
    "scripts/auto-install.sh"
    "scripts/install.sh"
    "scripts/bootstrap.sh"
    "scripts/enhanced-auto-install.sh"
    "scripts/update.sh"
    "scripts/backup.sh"
    "scripts/restore.sh"
    "scripts/diagnose.sh"
    "scripts/health-check.sh"
    "scripts/setup-ssl.sh"
    "scripts/setup-permissions.sh"
    "scripts/portainer-deploy.sh"
)

# Configurar permissões
for script in "${SCRIPTS[@]}"; do
    if [ -f "$script" ]; then
        chmod +x "$script"
        echo -e "${GREEN}✓${NC} $script"
    else
        echo -e "${YELLOW}!${NC} $script (não encontrado)"
    fi
done

echo ""
echo -e "${GREEN}✅ Permissões configuradas com sucesso!${NC}"
echo ""
echo "Você agora pode executar:"
echo ""
echo "  ${CYAN}Instalação:${NC}"
echo "    sudo ./scripts/auto-install.sh     # Instalador principal"
echo "    sudo ./scripts/install.sh          # Instalador simples"
echo ""
echo "  ${CYAN}Manutenção:${NC}"
echo "    sudo ./scripts/update.sh           # Atualizar OmniFlow"
echo "    sudo ./scripts/backup.sh           # Criar backup"
echo "    sudo ./scripts/restore.sh          # Restaurar backup"
echo ""
echo "  ${CYAN}Diagnóstico:${NC}"
echo "    sudo ./scripts/diagnose.sh         # Diagnóstico completo"
echo "    sudo ./scripts/health-check.sh     # Verificação de saúde"
echo ""
echo "  ${CYAN}SSL/HTTPS:${NC}"
echo "    sudo ./scripts/setup-ssl.sh        # Configurar SSL"
echo ""
