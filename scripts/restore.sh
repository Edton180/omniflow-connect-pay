#!/bin/bash
# =============================================================================
# OmniFlow Restore Script
# Restauração de backups do sistema
# =============================================================================

set -euo pipefail

# Configurações
BACKUP_DIR="${BACKUP_DIR:-/backups/omniflow}"
APP_DIR="${APP_DIR:-/opt/omniflow}"
LOG_FILE="/var/log/omniflow-restore.log"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG_FILE"; }
print_success() { echo -e "${GREEN}✓ $*${NC}"; log "SUCCESS: $*"; }
print_error() { echo -e "${RED}✗ $*${NC}"; log "ERROR: $*"; }
print_warning() { echo -e "${YELLOW}⚠ $*${NC}"; log "WARNING: $*"; }
print_info() { echo -e "${BLUE}ℹ $*${NC}"; log "INFO: $*"; }
print_step() { echo -e "${CYAN}➤ $*${NC}"; log "STEP: $*"; }

# Listar backups disponíveis
list_backups() {
    echo ""
    echo -e "${CYAN}═══ Backups Disponíveis ═══${NC}"
    echo ""
    
    if [[ ! -d "$BACKUP_DIR" ]] || [[ -z "$(ls -A "$BACKUP_DIR" 2>/dev/null)" ]]; then
        print_warning "Nenhum backup encontrado em $BACKUP_DIR"
        return 1
    fi
    
    local count=0
    for backup in "$BACKUP_DIR"/*.tar.gz; do
        if [[ -f "$backup" ]]; then
            count=$((count + 1))
            local filename=$(basename "$backup")
            local size=$(du -h "$backup" | cut -f1)
            local date=$(stat -c %y "$backup" 2>/dev/null | cut -d'.' -f1 || stat -f %Sm "$backup" 2>/dev/null)
            printf "  %2d) %-45s %8s  %s\n" "$count" "$filename" "$size" "$date"
        fi
    done
    
    if [[ $count -eq 0 ]]; then
        print_warning "Nenhum backup encontrado"
        return 1
    fi
    
    echo ""
    return 0
}

# Selecionar backup
select_backup() {
    list_backups || exit 1
    
    read -p "Digite o número do backup para restaurar (ou caminho completo): " selection
    
    # Se for número, converter para nome do arquivo
    if [[ "$selection" =~ ^[0-9]+$ ]]; then
        local count=0
        for backup in "$BACKUP_DIR"/*.tar.gz; do
            count=$((count + 1))
            if [[ $count -eq $selection ]]; then
                echo "$backup"
                return
            fi
        done
        print_error "Número inválido"
        exit 1
    else
        echo "$selection"
    fi
}

# Verificar integridade do backup
verify_backup() {
    local backup_file=$1
    
    print_step "Verificando integridade do backup..."
    
    if [[ ! -f "$backup_file" ]]; then
        print_error "Arquivo não encontrado: $backup_file"
        exit 1
    fi
    
    # Verificar se é um arquivo tar.gz válido
    if ! tar -tzf "$backup_file" &>/dev/null; then
        print_error "Arquivo de backup corrompido ou inválido"
        exit 1
    fi
    
    # Listar conteúdo
    local file_count=$(tar -tzf "$backup_file" | wc -l)
    print_success "Backup válido: $file_count arquivos"
}

# Criar backup antes de restaurar
create_pre_restore_backup() {
    print_step "Criando backup de segurança antes da restauração..."
    
    local pre_restore_backup="$BACKUP_DIR/pre_restore_$(date +%Y%m%d_%H%M%S).tar.gz"
    
    if [[ -d "$APP_DIR" ]]; then
        cd "$APP_DIR"
        tar -czf "$pre_restore_backup" --exclude='node_modules' --exclude='.git' . 2>/dev/null || true
        print_success "Backup de segurança criado: $pre_restore_backup"
    fi
}

# Parar serviços
stop_services() {
    print_step "Parando serviços..."
    
    # Parar Docker Compose se estiver rodando
    if [[ -f "$APP_DIR/docker-compose.yml" ]]; then
        cd "$APP_DIR"
        docker-compose down 2>/dev/null || true
    fi
    
    # Parar PM2 se estiver rodando
    pm2 stop all 2>/dev/null || true
    
    print_success "Serviços parados"
}

# Restaurar backup
restore_backup() {
    local backup_file=$1
    
    print_step "Restaurando backup..."
    
    # Criar diretório se não existir
    mkdir -p "$APP_DIR"
    
    # Limpar diretório (mantendo .env e node_modules)
    cd "$APP_DIR"
    find . -maxdepth 1 ! -name '.' ! -name '..' ! -name '.env' ! -name 'node_modules' -exec rm -rf {} \; 2>/dev/null || true
    
    # Extrair backup
    tar -xzf "$backup_file" -C "$APP_DIR"
    
    print_success "Arquivos restaurados"
}

# Reinstalar dependências
reinstall_dependencies() {
    print_step "Reinstalando dependências..."
    
    cd "$APP_DIR"
    
    if [[ -f "package.json" ]]; then
        npm ci --production=false
        print_success "Dependências instaladas"
    fi
}

# Rebuild aplicação
rebuild_app() {
    print_step "Reconstruindo aplicação..."
    
    cd "$APP_DIR"
    
    if [[ -f "package.json" ]]; then
        npm run build
        print_success "Build concluído"
    fi
}

# Reiniciar serviços
restart_services() {
    print_step "Reiniciando serviços..."
    
    cd "$APP_DIR"
    
    # Docker Compose
    if [[ -f "docker-compose.yml" ]]; then
        docker-compose up -d --build
        print_success "Docker Compose iniciado"
    fi
    
    # Nginx
    systemctl reload nginx 2>/dev/null || true
    
    print_success "Serviços reiniciados"
}

# Verificar restauração
verify_restoration() {
    print_step "Verificando restauração..."
    
    local errors=0
    
    # Verificar arquivos essenciais
    for file in package.json index.html vite.config.ts; do
        if [[ -f "$APP_DIR/$file" ]]; then
            print_success "Arquivo encontrado: $file"
        else
            print_warning "Arquivo não encontrado: $file"
            errors=$((errors + 1))
        fi
    done
    
    # Verificar diretórios
    for dir in src public; do
        if [[ -d "$APP_DIR/$dir" ]]; then
            print_success "Diretório encontrado: $dir"
        else
            print_warning "Diretório não encontrado: $dir"
            errors=$((errors + 1))
        fi
    done
    
    # Verificar build
    if [[ -d "$APP_DIR/dist" ]]; then
        print_success "Build encontrado em dist/"
    else
        print_warning "Build não encontrado. Execute: npm run build"
        errors=$((errors + 1))
    fi
    
    if [[ $errors -eq 0 ]]; then
        print_success "Restauração verificada com sucesso!"
    else
        print_warning "Restauração concluída com $errors avisos"
    fi
}

# Rollback
rollback() {
    print_error "Erro durante a restauração! Iniciando rollback..."
    
    local pre_restore_backup=$(ls -t "$BACKUP_DIR"/pre_restore_*.tar.gz 2>/dev/null | head -1)
    
    if [[ -n "$pre_restore_backup" ]]; then
        print_step "Restaurando backup de segurança..."
        restore_backup "$pre_restore_backup"
        restart_services
        print_success "Rollback concluído"
    else
        print_error "Nenhum backup de segurança encontrado para rollback"
    fi
    
    exit 1
}

# Menu de ajuda
show_help() {
    echo "Uso: $0 [opções] [arquivo_backup]"
    echo ""
    echo "Opções:"
    echo "  -l, --list      Listar backups disponíveis"
    echo "  -v, --verify    Verificar integridade do backup"
    echo "  -f, --force     Forçar restauração sem confirmação"
    echo "  -h, --help      Mostrar esta ajuda"
    echo ""
    echo "Exemplos:"
    echo "  $0                                    # Modo interativo"
    echo "  $0 -l                                 # Listar backups"
    echo "  $0 backup.tar.gz                      # Restaurar backup específico"
    echo "  $0 -f /backups/omniflow/backup.tar.gz # Forçar restauração"
    echo ""
    echo "Variáveis de ambiente:"
    echo "  BACKUP_DIR  - Diretório de backups (default: /backups/omniflow)"
    echo "  APP_DIR     - Diretório da aplicação (default: /opt/omniflow)"
    echo ""
}

# Função principal
main() {
    local backup_file=""
    local force=false
    local verify_only=false
    
    # Parser de argumentos
    while [[ $# -gt 0 ]]; do
        case $1 in
            -l|--list)
                list_backups
                exit 0
                ;;
            -v|--verify)
                verify_only=true
                shift
                ;;
            -f|--force)
                force=true
                shift
                ;;
            -h|--help)
                show_help
                exit 0
                ;;
            *)
                backup_file="$1"
                shift
                ;;
        esac
    done
    
    # Verificar root
    if [[ $EUID -ne 0 ]]; then
        print_error "Este script precisa ser executado como root"
        exit 1
    fi
    
    # Criar diretórios necessários
    mkdir -p "$BACKUP_DIR"
    mkdir -p "$(dirname "$LOG_FILE")"
    
    # Se nenhum backup foi especificado, modo interativo
    if [[ -z "$backup_file" ]]; then
        backup_file=$(select_backup)
    fi
    
    # Verificar backup
    verify_backup "$backup_file"
    
    # Se apenas verificação, sair
    if [[ "$verify_only" == true ]]; then
        exit 0
    fi
    
    # Confirmar restauração
    if [[ "$force" != true ]]; then
        echo ""
        print_warning "ATENÇÃO: A restauração irá sobrescrever a instalação atual!"
        echo ""
        read -p "Deseja continuar? (s/N): " confirm
        [[ "$confirm" =~ ^[Ss]$ ]] || exit 0
    fi
    
    # Configurar trap para rollback em caso de erro
    trap rollback ERR
    
    # Executar restauração
    echo ""
    print_info "Iniciando restauração de: $(basename "$backup_file")"
    echo ""
    
    create_pre_restore_backup
    stop_services
    restore_backup "$backup_file"
    reinstall_dependencies
    rebuild_app
    restart_services
    verify_restoration
    
    echo ""
    print_success "Restauração concluída com sucesso!"
    echo ""
    echo "Próximos passos:"
    echo "  1. Verifique se a aplicação está funcionando"
    echo "  2. Teste as principais funcionalidades"
    echo "  3. Verifique os logs: tail -f /var/log/nginx/access.log"
    echo ""
}

main "$@"
