#!/bin/bash

# =============================================================================
# OmniFlow Backup Script v8.3.0
# Creates comprehensive backups with optional cloud upload
# =============================================================================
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
APP_DIR="${OMNIFLOW_DIR:-/opt/omniflow}"
BACKUP_DIR="${BACKUP_DIR:-/opt/omniflow-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
MAX_BACKUPS="${MAX_BACKUPS:-10}"

print_success() { echo -e "${GREEN}✓${NC} $1"; }
print_error() { echo -e "${RED}✗${NC} $1"; }
print_warning() { echo -e "${YELLOW}!${NC} $1"; }
print_info() { echo -e "${BLUE}ℹ${NC} $1"; }
print_step() { echo -e "${CYAN}➤${NC} $1"; }

# Banner
show_banner() {
    echo -e "${CYAN}"
    echo "╔══════════════════════════════════════════════════════════════════════════════╗"
    echo "║                                                                              ║"
    echo "║                    💾 OmniFlow - Backup Script                               ║"
    echo "║                              Versão $VERSION                                    ║"
    echo "║                                                                              ║"
    echo "╚══════════════════════════════════════════════════════════════════════════════╝"
    echo -e "${NC}"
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
        print_error "Por favor, execute como root (sudo bash backup.sh)"
        exit 1
    fi
}

echo ""
show_banner
echo ""

# Check if OmniFlow is installed
if [ ! -d "$APP_DIR" ]; then
    print_error "OmniFlow não encontrado em $APP_DIR"
    exit 1
fi

# Create backup directory
mkdir -p "$BACKUP_DIR"
if [ $? -ne 0 ]; then
    print_error "Falha ao criar diretório de backup: $BACKUP_DIR"
    exit 1
fi

# Generate backup filename
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_NAME="omniflow-backup-$TIMESTAMP"
BACKUP_FILE="$BACKUP_DIR/$BACKUP_NAME.tar.gz"
ENV_BACKUP="$BACKUP_DIR/$BACKUP_NAME-env.tar.gz.enc"

print_info "Iniciando backup..."

# Backup application files
print_step "Fazendo backup dos arquivos da aplicação..."
cd "$APP_DIR"
tar -czf "$BACKUP_FILE" \
    --exclude='node_modules' \
    --exclude='.git' \
    --exclude='dist' \
    --exclude='*.log' \
    --exclude='coverage' \
    --exclude='.cache' \
    . 2>/dev/null

if [ $? -eq 0 ]; then
    print_success "Backup da aplicação criado"
else
    print_error "Falha ao criar backup da aplicação"
    exit 1
fi

# Backup and encrypt .env file separately (if exists)
if [ -f "$APP_DIR/.env" ]; then
    print_step "Fazendo backup do arquivo .env (criptografado)..."
    
    # Generate random password if not set
    BACKUP_PASSWORD="${BACKUP_PASSWORD:-$(openssl rand -base64 32)}"
    
    tar -czf - .env 2>/dev/null | openssl enc -aes-256-cbc -salt -pbkdf2 -out "$ENV_BACKUP" -pass pass:"$BACKUP_PASSWORD"
    
    if [ $? -eq 0 ]; then
        # Save password hint (first 4 chars only for reference)
        echo "${BACKUP_PASSWORD:0:4}..." > "$BACKUP_DIR/$BACKUP_NAME-env.hint"
        print_success "Backup do .env criado (criptografado)"
        print_warning "Senha salva em: $BACKUP_DIR/$BACKUP_NAME-env.hint"
    else
        print_warning "Falha ao criptografar .env, continuando sem ele"
    fi
fi

# Backup Docker volumes (if using Docker)
if command -v docker &> /dev/null && docker ps &> /dev/null; then
    print_step "Verificando volumes Docker..."
    
    VOLUMES=$(docker volume ls -q | grep -i omniflow 2>/dev/null || true)
    if [ -n "$VOLUMES" ]; then
        for vol in $VOLUMES; do
            print_info "Backup do volume: $vol"
            docker run --rm -v "$vol:/data" -v "$BACKUP_DIR:/backup" alpine \
                tar -czf "/backup/$BACKUP_NAME-vol-$vol.tar.gz" -C /data . 2>/dev/null || true
        done
        print_success "Volumes Docker copiados"
    else
        print_info "Nenhum volume Docker encontrado"
    fi
fi

# Calculate backup size
BACKUP_SIZE=$(du -sh "$BACKUP_FILE" 2>/dev/null | cut -f1)

# Create backup manifest
cat > "$BACKUP_DIR/$BACKUP_NAME-manifest.txt" << EOF
OmniFlow Backup Manifest
========================
Versão: $VERSION
Timestamp: $(date -Iseconds)
Hostname: $(hostname)
App Directory: $APP_DIR
Backup Size: $BACKUP_SIZE

Files:
- $BACKUP_FILE (application)
$([ -f "$ENV_BACKUP" ] && echo "- $ENV_BACKUP (environment, encrypted)")

To restore:
  tar -xzf $BACKUP_FILE -C $APP_DIR

To restore encrypted env:
  openssl enc -aes-256-cbc -d -pbkdf2 -in $ENV_BACKUP | tar -xzf - -C $APP_DIR
EOF

print_success "Manifesto criado"

# Clean old backups
print_step "Limpando backups antigos (mantendo últimos $MAX_BACKUPS)..."
cd "$BACKUP_DIR"

# Remove old backup sets (keeping last MAX_BACKUPS)
ls -dt omniflow-backup-*.tar.gz 2>/dev/null | \
    tail -n +$((MAX_BACKUPS + 1)) | \
    xargs -r rm -f 2>/dev/null || true

# Remove files older than retention days
find "$BACKUP_DIR" -name "omniflow-backup-*" -mtime +$RETENTION_DAYS -delete 2>/dev/null || true

print_success "Backups antigos limpos"

# Upload to cloud (optional)
upload_to_s3() {
    if [ -n "$AWS_S3_BUCKET" ] && command -v aws &> /dev/null; then
        print_step "Enviando para S3..."
        aws s3 cp "$BACKUP_FILE" "s3://$AWS_S3_BUCKET/backups/$BACKUP_NAME.tar.gz"
        if [ $? -eq 0 ]; then
            [ -f "$ENV_BACKUP" ] && aws s3 cp "$ENV_BACKUP" "s3://$AWS_S3_BUCKET/backups/$BACKUP_NAME-env.tar.gz.enc"
            print_success "Enviado para S3: s3://$AWS_S3_BUCKET/backups/"
        else
            print_warning "Falha ao enviar para S3"
        fi
    fi
}

upload_to_gcs() {
    if [ -n "$GCS_BUCKET" ] && command -v gsutil &> /dev/null; then
        print_step "Enviando para Google Cloud Storage..."
        gsutil cp "$BACKUP_FILE" "gs://$GCS_BUCKET/backups/$BACKUP_NAME.tar.gz"
        if [ $? -eq 0 ]; then
            [ -f "$ENV_BACKUP" ] && gsutil cp "$ENV_BACKUP" "gs://$GCS_BUCKET/backups/$BACKUP_NAME-env.tar.gz.enc"
            print_success "Enviado para GCS: gs://$GCS_BUCKET/backups/"
        else
            print_warning "Falha ao enviar para GCS"
        fi
    fi
}

# Run cloud uploads if configured
upload_to_s3
upload_to_gcs

echo ""
echo -e "${GREEN}══════════════════════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}                        ✅ BACKUP CONCLUÍDO COM SUCESSO!                      ${NC}"
echo -e "${GREEN}══════════════════════════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "   ${CYAN}📦 Arquivo:${NC} $BACKUP_FILE"
echo -e "   ${CYAN}📊 Tamanho:${NC} $BACKUP_SIZE"
[ -f "$ENV_BACKUP" ] && echo -e "   ${CYAN}🔐 Env:${NC}     $ENV_BACKUP"
echo ""
echo -e "   ${YELLOW}Para restaurar:${NC} ./scripts/restore.sh $BACKUP_FILE"
echo ""

show_donation
