#!/bin/bash

# ╔══════════════════════════════════════════════════════════════════════════════╗
# ║                                                                              ║
# ║                    🔄 OmniFlow - Update Script v8.3.0                        ║
# ║                                                                              ║
# ║              Atualiza o OmniFlow para a versão mais recente                  ║
# ║                                                                              ║
# ╚══════════════════════════════════════════════════════════════════════════════╝
#
# NAO usar set -e - tratamento de erro manual para maior controle
#
# Autor: Edton180
# Copyright: 2024-2026 OmniFlow
# Licença: MIT
#
# Uso: sudo bash update.sh
#

# Reset de cores
tput init 2>/dev/null || true

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m'
BOLD='\033[1m'

# Variáveis
VERSION="8.3.0"
PIX_KEY="04646947285"
APP_DIR="/opt/omniflow"
BACKUP_DIR="/opt/omniflow-backups"

# Funções
print_success() {
    echo -e "${GREEN}✓${NC} $1"
}

print_error() {
    echo -e "${RED}✗${NC} $1"
}

print_info() {
    echo -e "${CYAN}ℹ${NC} $1"
}

print_step() {
    echo -e "${YELLOW}→${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

# Banner
show_banner() {
    clear
    echo -e "${CYAN}"
    echo "╔══════════════════════════════════════════════════════════════════════════════╗"
    echo "║                                                                              ║"
    echo "║                    🔄 OmniFlow - Update Script                               ║"
    echo "║                              Versão $VERSION                                    ║"
    echo "║                                                                              ║"
    echo "╚══════════════════════════════════════════════════════════════════════════════╝"
    echo -e "${NC}"
    echo ""
}

# Doação
show_donation() {
    echo -e "${MAGENTA}┌───────────────────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${MAGENTA}│${NC}   ${WHITE}💝 Gostou do OmniFlow? Apoie o projeto!${NC}"
    echo -e "${MAGENTA}│${NC}"
    echo -e "${MAGENTA}│${NC}   ${CYAN}🔑 Pix: ${BOLD}$PIX_KEY${NC} (CPF)"
    echo -e "${MAGENTA}│${NC}"
    echo -e "${MAGENTA}│${NC}   ${WHITE}Sua doação ajuda a manter este projeto open source!${NC}"
    echo -e "${MAGENTA}└───────────────────────────────────────────────────────────────────────────┘${NC}"
    echo ""
}

# Verificar reboot pendente
check_reboot_required() {
    if [ -f /var/run/reboot-required ]; then
        print_warning "Sistema precisa reiniciar antes de continuar!"
        print_info "Execute: sudo reboot"
        exit 1
    fi
}

# Verificar root
check_root() {
    if [ "$EUID" -ne 0 ]; then
        print_error "Por favor, execute como root (sudo bash update.sh)"
        exit 1
    fi
}

# Verificar instalação
check_installation() {
    if [ ! -d "$APP_DIR" ]; then
        print_error "OmniFlow não está instalado em $APP_DIR"
        print_info "Execute primeiro o script de instalação"
        exit 1
    fi
    
    if [ ! -d "$APP_DIR/.git" ]; then
        print_error "Diretório não é um repositório Git"
        exit 1
    fi
}

# Criar backup
create_backup() {
    print_step "[1/5] Criando backup..."
    
    mkdir -p $BACKUP_DIR
    
    BACKUP_NAME="omniflow-backup-$(date +%Y%m%d-%H%M%S)"
    
    # Backup dos arquivos (exceto node_modules e .git)
    tar -czf "$BACKUP_DIR/$BACKUP_NAME.tar.gz" \
        --exclude='node_modules' \
        --exclude='.git' \
        --exclude='dist' \
        -C /opt omniflow 2>/dev/null || true
    
    if [ -f "$BACKUP_DIR/$BACKUP_NAME.tar.gz" ]; then
        print_success "Backup criado: $BACKUP_DIR/$BACKUP_NAME.tar.gz"
    else
        print_warning "Falha ao criar backup, continuando..."
    fi
}

# Atualizar código
update_code() {
    print_step "[2/5] Baixando atualizações..."
    
    cd $APP_DIR
    
    # Salvar alterações locais
    git stash 2>/dev/null || true
    
    # Buscar atualizações
    git fetch origin
    
    if [ $? -ne 0 ]; then
        print_error "Falha ao buscar atualizações do repositório"
        return 1
    fi
    
    # Obter branch atual
    CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
    
    # Verificar se há atualizações
    LOCAL=$(git rev-parse HEAD)
    REMOTE=$(git rev-parse origin/$CURRENT_BRANCH)
    
    if [ "$LOCAL" = "$REMOTE" ]; then
        print_info "Já está na versão mais recente!"
    else
        # Atualizar
        git pull origin $CURRENT_BRANCH
        if [ $? -eq 0 ]; then
            print_success "Código atualizado"
        else
            print_error "Falha ao atualizar código"
            return 1
        fi
    fi
}

# Parar containers
stop_containers() {
    print_step "[3/5] Parando containers..."
    
    cd $APP_DIR
    
    if docker compose version &> /dev/null; then
        docker compose down 2>/dev/null || true
    else
        docker-compose down 2>/dev/null || true
    fi
    
    # Parar PM2 se estiver rodando
    pm2 stop all 2>/dev/null || true
    
    print_success "Containers parados"
}

# Rebuild e restart
rebuild_containers() {
    print_step "[4/5] Reconstruindo e reiniciando..."
    
    cd $APP_DIR
    
    # Instalar dependências
    npm ci 2>/dev/null || npm install
    
    # Build da aplicação
    npm run build
    
    if [ $? -ne 0 ]; then
        print_error "Falha no build da aplicação"
        return 1
    fi
    
    if docker compose version &> /dev/null; then
        docker compose up -d --build
    else
        docker-compose up -d --build
    fi
    
    # Reiniciar PM2 se tiver ecosystem.config.js
    if [ -f "ecosystem.config.js" ] && command -v pm2 &> /dev/null; then
        pm2 restart ecosystem.config.js 2>/dev/null || pm2 start ecosystem.config.js
    fi
    
    print_success "Containers reconstruídos"
}

# Verificar status
verify_update() {
    print_step "[5/5] Verificando atualização..."
    
    sleep 10
    
    cd $APP_DIR
    
    local success=false
    
    # Verificar Docker
    if docker compose ps 2>/dev/null | grep -q "Up" || docker-compose ps 2>/dev/null | grep -q "Up"; then
        success=true
    fi
    
    # Verificar PM2
    if command -v pm2 &> /dev/null && pm2 list 2>/dev/null | grep -q "online"; then
        success=true
    fi
    
    if [ "$success" = true ]; then
        echo ""
        echo -e "${GREEN}══════════════════════════════════════════════════════════════════════════════${NC}"
        echo -e "${GREEN}                     ✅ ATUALIZAÇÃO CONCLUÍDA COM SUCESSO!                    ${NC}"
        echo -e "${GREEN}══════════════════════════════════════════════════════════════════════════════${NC}"
        echo ""
        echo -e "   ${CYAN}📍 Versão:${NC} $(git describe --tags 2>/dev/null || git rev-parse --short HEAD)"
        echo -e "   ${CYAN}📅 Data:${NC} $(date '+%d/%m/%Y %H:%M:%S')"
        echo ""
        echo -e "   ${YELLOW}Comandos úteis:${NC}"
        echo -e "   • Ver logs: ${WHITE}docker compose logs -f${NC}"
        echo -e "   • Status: ${WHITE}docker compose ps${NC}"
        echo -e "   • PM2: ${WHITE}pm2 status${NC}"
        echo ""
        
        return 0
    else
        print_error "Falha ao reiniciar após atualização"
        print_warning "Restaurando backup..."
        
        # Restaurar backup
        cd /opt
        rm -rf omniflow
        tar -xzf "$BACKUP_DIR/$BACKUP_NAME.tar.gz" 2>/dev/null
        
        cd $APP_DIR
        if docker compose version &> /dev/null; then
            docker compose up -d --build
        else
            docker-compose up -d --build
        fi
        
        print_info "Backup restaurado"
        
        return 1
    fi
}

# Limpar backups antigos
cleanup_old_backups() {
    print_info "Limpando backups antigos (mantendo últimos 5)..."
    
    cd $BACKUP_DIR
    ls -tp | grep -v '/$' | tail -n +6 | xargs -r rm -- 2>/dev/null || true
}

# Main
main() {
    show_banner
    check_root
    check_reboot_required
    check_installation
    
    echo -e "${CYAN}Iniciando atualização do OmniFlow...${NC}"
    echo ""
    
    create_backup
    stop_containers
    update_code
    rebuild_containers
    
    if verify_update; then
        cleanup_old_backups
        show_donation
    else
        exit 1
    fi
}

main "$@"
