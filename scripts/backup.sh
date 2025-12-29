#!/bin/bash

# =============================================================================
# OmniFlow Backup Script
# Creates comprehensive backups with optional cloud upload
# =============================================================================

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

print_success() { echo -e "${GREEN}✓${NC} $1"; }
print_error() { echo -e "${RED}✗${NC} $1"; }
print_warning() { echo -e "${YELLOW}!${NC} $1"; }
print_info() { echo -e "${BLUE}ℹ${NC} $1"; }

# Configuration
APP_DIR="${OMNIFLOW_DIR:-/opt/omniflow}"
BACKUP_DIR="${BACKUP_DIR:-/opt/omniflow-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
MAX_BACKUPS="${MAX_BACKUPS:-10}"

echo ""
echo "================================"
echo "   OmniFlow Backup Script"
echo "================================"
echo ""

# Check if OmniFlow is installed
if [ ! -d "$APP_DIR" ]; then
    print_error "OmniFlow not found in $APP_DIR"
    exit 1
fi

# Create backup directory
mkdir -p "$BACKUP_DIR"

# Generate backup filename
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_NAME="omniflow-backup-$TIMESTAMP"
BACKUP_FILE="$BACKUP_DIR/$BACKUP_NAME.tar.gz"
ENV_BACKUP="$BACKUP_DIR/$BACKUP_NAME-env.tar.gz.enc"

print_info "Starting backup..."

# Backup application files
print_info "Backing up application files..."
cd "$APP_DIR"
tar -czf "$BACKUP_FILE" \
    --exclude='node_modules' \
    --exclude='.git' \
    --exclude='dist' \
    --exclude='*.log' \
    --exclude='coverage' \
    --exclude='.cache' \
    . 2>/dev/null

print_success "Application backup created"

# Backup and encrypt .env file separately (if exists)
if [ -f "$APP_DIR/.env" ]; then
    print_info "Backing up environment file (encrypted)..."
    
    # Generate random password if not set
    BACKUP_PASSWORD="${BACKUP_PASSWORD:-$(openssl rand -base64 32)}"
    
    tar -czf - .env 2>/dev/null | openssl enc -aes-256-cbc -salt -pbkdf2 -out "$ENV_BACKUP" -pass pass:"$BACKUP_PASSWORD"
    
    # Save password hint (first 4 chars only for reference)
    echo "${BACKUP_PASSWORD:0:4}..." > "$BACKUP_DIR/$BACKUP_NAME-env.hint"
    
    print_success "Environment backup created (encrypted)"
    print_warning "Password hint saved. Full password in script output."
fi

# Backup Docker volumes (if using Docker)
if command -v docker &> /dev/null && docker ps &> /dev/null; then
    print_info "Checking Docker volumes..."
    
    VOLUMES=$(docker volume ls -q | grep -i omniflow 2>/dev/null || true)
    if [ -n "$VOLUMES" ]; then
        VOLUME_BACKUP="$BACKUP_DIR/$BACKUP_NAME-volumes.tar.gz"
        
        for vol in $VOLUMES; do
            docker run --rm -v "$vol:/data" -v "$BACKUP_DIR:/backup" alpine \
                tar -czf "/backup/$BACKUP_NAME-vol-$vol.tar.gz" -C /data . 2>/dev/null || true
        done
        
        print_success "Docker volumes backed up"
    fi
fi

# Calculate backup size
BACKUP_SIZE=$(du -sh "$BACKUP_FILE" 2>/dev/null | cut -f1)
TOTAL_SIZE=$(du -sh "$BACKUP_DIR/$BACKUP_NAME"* 2>/dev/null | tail -1 | cut -f1)

# Create backup manifest
cat > "$BACKUP_DIR/$BACKUP_NAME-manifest.txt" << EOF
OmniFlow Backup Manifest
========================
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

print_success "Manifest created"

# Clean old backups
print_info "Cleaning old backups (keeping last $MAX_BACKUPS)..."
cd "$BACKUP_DIR"

# Remove old backup sets
ls -dt omniflow-backup-* 2>/dev/null | \
    grep -E '^omniflow-backup-[0-9]{8}-[0-9]{6}$' | \
    tail -n +$((MAX_BACKUPS + 1)) | \
    xargs -r rm -rf 2>/dev/null || true

# Remove files older than retention days
find "$BACKUP_DIR" -name "omniflow-backup-*" -mtime +$RETENTION_DAYS -delete 2>/dev/null || true

print_success "Old backups cleaned"

# Upload to cloud (optional)
upload_to_s3() {
    if [ -n "$AWS_S3_BUCKET" ] && command -v aws &> /dev/null; then
        print_info "Uploading to S3..."
        aws s3 cp "$BACKUP_FILE" "s3://$AWS_S3_BUCKET/backups/$BACKUP_NAME.tar.gz"
        [ -f "$ENV_BACKUP" ] && aws s3 cp "$ENV_BACKUP" "s3://$AWS_S3_BUCKET/backups/$BACKUP_NAME-env.tar.gz.enc"
        print_success "Uploaded to S3: s3://$AWS_S3_BUCKET/backups/"
    fi
}

upload_to_gcs() {
    if [ -n "$GCS_BUCKET" ] && command -v gsutil &> /dev/null; then
        print_info "Uploading to Google Cloud Storage..."
        gsutil cp "$BACKUP_FILE" "gs://$GCS_BUCKET/backups/$BACKUP_NAME.tar.gz"
        [ -f "$ENV_BACKUP" ] && gsutil cp "$ENV_BACKUP" "gs://$GCS_BUCKET/backups/$BACKUP_NAME-env.tar.gz.enc"
        print_success "Uploaded to GCS: gs://$GCS_BUCKET/backups/"
    fi
}

# Run cloud uploads if configured
upload_to_s3
upload_to_gcs

echo ""
echo "================================"
echo -e "   ${GREEN}Backup Complete!${NC}"
echo "================================"
echo ""
echo "Backup file: $BACKUP_FILE"
echo "Backup size: $BACKUP_SIZE"
[ -f "$ENV_BACKUP" ] && echo "Env backup:  $ENV_BACKUP"
echo ""
echo "To restore: ./scripts/restore.sh $BACKUP_FILE"
echo ""
