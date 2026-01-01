#!/bin/bash

# ========================================
# OmniFlow Simple Installation Script v2.1
# Suporta execução via pipe: curl ... | sudo bash
# ========================================

# NÃO usar set -e pois causa problemas com comandos opcionais
# set -e  # REMOVIDO

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Redirecionar stdin para terminal se executando via pipe
if [ ! -t 0 ] && [ -e /dev/tty ]; then
    exec 0</dev/tty
fi

echo ""
echo -e "${BLUE}════════════════════════════════════════════${NC}"
echo -e "${BLUE}   OmniFlow - Script de Instalação v2.1${NC}"
echo -e "${BLUE}════════════════════════════════════════════${NC}"
echo ""

# Funções de output
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_info() {
    echo -e "${YELLOW}ℹ $1${NC}"
}

print_step() {
    echo -e "${BLUE}▶ $1${NC}"
}

# Verificar root
if [[ $EUID -ne 0 ]]; then
    print_error "Este script precisa ser executado como root"
    print_info "Use: sudo bash $0"
    exit 1
fi
print_success "Executando como root"

# Detectar OS
if [[ -f /etc/os-release ]]; then
    . /etc/os-release
    OS=$ID
    OS_VERSION=$VERSION_ID
else
    print_error "Não foi possível detectar o sistema operacional"
    exit 1
fi
print_success "Sistema detectado: $OS $OS_VERSION"

# ========================================
# Instalação do Docker
# ========================================

print_step "Verificando Docker..."

if command -v docker &> /dev/null; then
    print_success "Docker já instalado: $(docker --version)"
else
    print_step "Instalando Docker..."
    
    case "$OS" in
        ubuntu|debian)
            apt-get update -qq
            apt-get install -y -qq ca-certificates curl gnupg lsb-release
            
            mkdir -p /etc/apt/keyrings
            curl -fsSL "https://download.docker.com/linux/$OS/gpg" | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
            
            echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/$OS $(lsb_release -cs) stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null
            
            apt-get update -qq
            apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-compose-plugin
            ;;
        centos|rhel|fedora)
            yum install -y yum-utils
            yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
            yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
            systemctl start docker
            systemctl enable docker
            ;;
        *)
            print_error "Sistema não suportado para instalação automática do Docker: $OS"
            print_info "Instale o Docker manualmente: https://docs.docker.com/engine/install/"
            exit 1
            ;;
    esac
    
    print_success "Docker instalado com sucesso"
fi

# ========================================
# Instalação do Docker Compose (standalone)
# ========================================

print_step "Verificando Docker Compose..."

if command -v docker-compose &> /dev/null; then
    print_success "Docker Compose já instalado: $(docker-compose --version)"
else
    print_step "Instalando Docker Compose..."
    
    COMPOSE_VERSION=$(curl -s https://api.github.com/repos/docker/compose/releases/latest | grep '"tag_name"' | cut -d'"' -f4)
    
    curl -L "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
    chmod +x /usr/local/bin/docker-compose
    
    print_success "Docker Compose instalado"
fi

# ========================================
# Instalação do Git
# ========================================

print_step "Verificando Git..."

if command -v git &> /dev/null; then
    print_success "Git já instalado: $(git --version)"
else
    print_step "Instalando Git..."
    
    case "$OS" in
        ubuntu|debian)
            apt-get install -y -qq git
            ;;
        centos|rhel|fedora)
            yum install -y git
            ;;
    esac
    
    print_success "Git instalado"
fi

# ========================================
# Configuração do Projeto
# ========================================

APP_DIR="/opt/omniflow"
print_step "Configurando diretório do projeto: $APP_DIR"

mkdir -p "$APP_DIR"
cd "$APP_DIR" || exit 1

# Clone ou atualização do repositório
if [[ -d ".git" ]]; then
    print_info "Repositório existente encontrado, atualizando..."
    git pull || print_warning "Falha ao atualizar repositório"
else
    echo ""
    echo -e "${YELLOW}Digite a URL do seu repositório Git:${NC}"
    
    # Usar read -r corretamente
    if ! read -r REPO_URL < /dev/tty 2>/dev/null; then
        read -r REPO_URL
    fi
    
    if [[ -z "$REPO_URL" ]]; then
        print_error "URL do repositório é obrigatória"
        exit 1
    fi
    
    git clone "$REPO_URL" . || {
        print_error "Falha ao clonar repositório"
        exit 1
    }
fi

print_success "Repositório configurado"

# ========================================
# Configuração do .env
# ========================================

print_step "Configurando variáveis de ambiente..."

if [[ -f ".env" ]]; then
    print_info "Arquivo .env já existe"
else
    echo ""
    echo -e "${YELLOW}Configure suas credenciais do Supabase:${NC}"
    echo ""
    
    echo "Supabase URL:"
    if ! read -r SUPABASE_URL < /dev/tty 2>/dev/null; then
        read -r SUPABASE_URL
    fi
    
    echo "Supabase Publishable Key:"
    if ! read -r SUPABASE_KEY < /dev/tty 2>/dev/null; then
        read -r SUPABASE_KEY
    fi
    
    echo "Supabase Project ID:"
    if ! read -r SUPABASE_PROJECT_ID < /dev/tty 2>/dev/null; then
        read -r SUPABASE_PROJECT_ID
    fi
    
    cat > .env << EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY
VITE_SUPABASE_PROJECT_ID=$SUPABASE_PROJECT_ID
EOF
    
    chmod 600 .env
    print_success "Arquivo .env criado"
fi

# ========================================
# Build e Start
# ========================================

print_step "Iniciando containers Docker..."

docker-compose down 2>/dev/null || true
docker-compose up -d --build || {
    print_error "Falha ao iniciar containers"
    echo "Verifique os logs: docker-compose logs"
    exit 1
}

# Aguardar inicialização
print_info "Aguardando aplicação iniciar..."
sleep 10

# Verificar status
if docker-compose ps | grep -q "Up"; then
    IP_ADDRESS=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")
    
    echo ""
    echo -e "${GREEN}════════════════════════════════════════════${NC}"
    echo -e "${GREEN}   Instalação Concluída com Sucesso!${NC}"
    echo -e "${GREEN}════════════════════════════════════════════${NC}"
    echo ""
    echo -e "  🌐 Acesse: ${BLUE}http://$IP_ADDRESS${NC}"
    echo ""
    echo -e "  ${YELLOW}Comandos Úteis:${NC}"
    echo "    docker-compose logs -f    # Ver logs"
    echo "    docker-compose stop       # Parar"
    echo "    docker-compose start      # Iniciar"
    echo "    docker-compose restart    # Reiniciar"
    echo ""
    echo -e "  ${YELLOW}Para atualizar:${NC}"
    echo "    cd $APP_DIR && git pull && docker-compose up -d --build"
    echo ""
else
    print_error "Aplicação não iniciou corretamente"
    echo "Verifique os logs: docker-compose logs"
    exit 1
fi
