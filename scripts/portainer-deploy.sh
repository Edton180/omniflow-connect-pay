#!/bin/bash

# =============================================================================
# OmniFlow Portainer Deploy Script v9.6.0
# Deploy e gerenciamento de stacks via API do Portainer
# =============================================================================
#
# NAO usar set -e ou set -euo pipefail - tratamento de erro manual
#
# Autor: Edton180
# Copyright: 2024-2026 OmniFlow
# Licença: MIT
#

# Reset de cores
tput init 2>/dev/null || true

# Configurações
VERSION="9.6.0"
PIX_KEY="04646947285"
PORTAINER_URL="${PORTAINER_URL:-https://localhost:9443}"
PORTAINER_API_KEY="${PORTAINER_API_KEY:-}"
STACK_NAME="omniflow"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.portainer.yml}"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
WHITE='\033[1;37m'
NC='\033[0m'

print_success() { echo -e "${GREEN}✓ $*${NC}"; }
print_error() { echo -e "${RED}✗ $*${NC}"; }
print_warning() { echo -e "${YELLOW}⚠ $*${NC}"; }
print_info() { echo -e "${BLUE}ℹ $*${NC}"; }

# Banner
show_banner() {
    echo -e "${CYAN}"
    echo "╔══════════════════════════════════════════════════════════════════════════════╗"
    echo "║                                                                              ║"
    echo "║                    🐳 OmniFlow - Portainer Deploy                            ║"
    echo "║                              Versão $VERSION                                    ║"
    echo "║                                                                              ║"
    echo "╚══════════════════════════════════════════════════════════════════════════════╝"
    echo -e "${NC}"
}

# Verificar dependências
check_dependencies() {
    if ! command -v curl &>/dev/null; then
        print_error "curl é necessário"
        exit 1
    fi
    
    if ! command -v jq &>/dev/null; then
        print_warning "jq não encontrado. Instalando..."
        if command -v apt-get &>/dev/null; then
            apt-get install -y jq 2>/dev/null
        elif command -v yum &>/dev/null; then
            yum install -y jq 2>/dev/null
        else
            print_error "Não foi possível instalar jq automaticamente"
            exit 1
        fi
    fi
}

# Obter API key do Portainer
get_api_key() {
    if [[ -n "$PORTAINER_API_KEY" ]]; then
        echo "$PORTAINER_API_KEY"
        return
    fi
    
    echo -n "Usuário do Portainer: "
    read username </dev/tty
    echo -n "Senha do Portainer: "
    read -s password </dev/tty
    echo ""
    
    local response
    response=$(curl -sk -X POST "${PORTAINER_URL}/api/auth" \
        -H "Content-Type: application/json" \
        -d "{\"username\":\"${username}\",\"password\":\"${password}\"}")
    
    local jwt
    jwt=$(echo "$response" | jq -r '.jwt')
    
    if [[ "$jwt" == "null" || -z "$jwt" ]]; then
        print_error "Falha na autenticação"
        exit 1
    fi
    
    echo "$jwt"
}

# Obter ID do endpoint
get_endpoint_id() {
    local api_key=$1
    
    local response
    response=$(curl -sk -X GET "${PORTAINER_URL}/api/endpoints" \
        -H "Authorization: Bearer ${api_key}")
    
    local endpoint_id
    endpoint_id=$(echo "$response" | jq -r '.[0].Id')
    
    if [[ "$endpoint_id" == "null" || -z "$endpoint_id" ]]; then
        print_error "Nenhum endpoint encontrado"
        exit 1
    fi
    
    echo "$endpoint_id"
}

# Verificar se stack existe
stack_exists() {
    local api_key=$1
    local stack_name=$2
    
    local response
    response=$(curl -sk -X GET "${PORTAINER_URL}/api/stacks" \
        -H "Authorization: Bearer ${api_key}")
    
    echo "$response" | jq -e ".[] | select(.Name==\"${stack_name}\")" &>/dev/null
}

# Obter ID da stack
get_stack_id() {
    local api_key=$1
    local stack_name=$2
    
    local response
    response=$(curl -sk -X GET "${PORTAINER_URL}/api/stacks" \
        -H "Authorization: Bearer ${api_key}")
    
    echo "$response" | jq -r ".[] | select(.Name==\"${stack_name}\") | .Id"
}

# Criar stack
create_stack() {
    local api_key=$1
    local endpoint_id=$2
    local stack_name=$3
    local compose_file=$4
    
    print_info "Criando stack ${stack_name}..."
    
    # Verificar arquivo compose
    if [[ ! -f "$compose_file" ]]; then
        print_error "Arquivo não encontrado: $compose_file"
        exit 1
    fi
    
    # Ler arquivo docker-compose
    local compose_content
    compose_content=$(cat "$compose_file")
    
    # Ler variáveis de ambiente do .env
    local env_vars="[]"
    if [[ -f .env ]]; then
        env_vars=$(cat .env | grep -v '^#' | grep '=' | jq -Rs 'split("\n") | map(select(length > 0)) | map(split("=") | {name: .[0], value: .[1:] | join("=")})')
    fi
    
    local response
    response=$(curl -sk -X POST "${PORTAINER_URL}/api/stacks?type=2&method=string&endpointId=${endpoint_id}" \
        -H "Authorization: Bearer ${api_key}" \
        -H "Content-Type: application/json" \
        -d "{
            \"name\": \"${stack_name}\",
            \"stackFileContent\": $(echo "$compose_content" | jq -Rs .),
            \"env\": ${env_vars}
        }")
    
    if echo "$response" | jq -e '.Id' &>/dev/null; then
        print_success "Stack criada com sucesso!"
    else
        print_error "Erro ao criar stack: $(echo "$response" | jq -r '.message // .details // .')"
        exit 1
    fi
}

# Atualizar stack
update_stack() {
    local api_key=$1
    local stack_id=$2
    local endpoint_id=$3
    local compose_file=$4
    
    print_info "Atualizando stack..."
    
    # Verificar arquivo compose
    if [[ ! -f "$compose_file" ]]; then
        print_error "Arquivo não encontrado: $compose_file"
        exit 1
    fi
    
    local compose_content
    compose_content=$(cat "$compose_file")
    
    local env_vars="[]"
    if [[ -f .env ]]; then
        env_vars=$(cat .env | grep -v '^#' | grep '=' | jq -Rs 'split("\n") | map(select(length > 0)) | map(split("=") | {name: .[0], value: .[1:] | join("=")})')
    fi
    
    local response
    response=$(curl -sk -X PUT "${PORTAINER_URL}/api/stacks/${stack_id}?endpointId=${endpoint_id}" \
        -H "Authorization: Bearer ${api_key}" \
        -H "Content-Type: application/json" \
        -d "{
            \"stackFileContent\": $(echo "$compose_content" | jq -Rs .),
            \"env\": ${env_vars},
            \"prune\": true
        }")
    
    if echo "$response" | jq -e '.Id' &>/dev/null; then
        print_success "Stack atualizada com sucesso!"
    else
        print_error "Erro ao atualizar stack: $(echo "$response" | jq -r '.message // .details // .')"
        exit 1
    fi
}

# Deletar stack
delete_stack() {
    local api_key=$1
    local stack_id=$2
    local endpoint_id=$3
    
    print_warning "Removendo stack..."
    
    curl -sk -X DELETE "${PORTAINER_URL}/api/stacks/${stack_id}?endpointId=${endpoint_id}" \
        -H "Authorization: Bearer ${api_key}"
    
    if [ $? -eq 0 ]; then
        print_success "Stack removida"
    else
        print_error "Falha ao remover stack"
    fi
}

# Mostrar status da stack
show_status() {
    local api_key=$1
    local stack_name=$2
    
    print_info "Status da stack ${stack_name}:"
    
    local response
    response=$(curl -sk -X GET "${PORTAINER_URL}/api/stacks" \
        -H "Authorization: Bearer ${api_key}")
    
    local stack
    stack=$(echo "$response" | jq ".[] | select(.Name==\"${stack_name}\")")
    
    if [[ -z "$stack" ]]; then
        print_warning "Stack não encontrada"
        return
    fi
    
    echo ""
    echo "  ID: $(echo "$stack" | jq -r '.Id')"
    echo "  Status: $(echo "$stack" | jq -r '.Status')"
    echo "  Tipo: $(echo "$stack" | jq -r '.Type')"
    echo "  Criada em: $(echo "$stack" | jq -r '.CreationDate')"
    echo ""
}

# Menu de ajuda
show_help() {
    echo "Uso: $0 [comando]"
    echo ""
    echo "Comandos:"
    echo "  deploy    - Criar ou atualizar stack"
    echo "  status    - Mostrar status da stack"
    echo "  delete    - Remover stack"
    echo "  help      - Mostrar esta ajuda"
    echo ""
    echo "Variáveis de ambiente:"
    echo "  PORTAINER_URL      - URL do Portainer (default: https://localhost:9443)"
    echo "  PORTAINER_API_KEY  - API key do Portainer (ou será solicitado)"
    echo "  COMPOSE_FILE       - Arquivo docker-compose (default: docker-compose.portainer.yml)"
    echo ""
}

# Função principal
main() {
    local command="${1:-deploy}"
    
    show_banner
    check_dependencies
    
    case "$command" in
        deploy)
            print_info "Iniciando deploy via Portainer..."
            
            local api_key
            api_key=$(get_api_key)
            
            local endpoint_id
            endpoint_id=$(get_endpoint_id "$api_key")
            
            if stack_exists "$api_key" "$STACK_NAME"; then
                print_info "Stack existente encontrada. Atualizando..."
                local stack_id
                stack_id=$(get_stack_id "$api_key" "$STACK_NAME")
                update_stack "$api_key" "$stack_id" "$endpoint_id" "$COMPOSE_FILE"
            else
                create_stack "$api_key" "$endpoint_id" "$STACK_NAME" "$COMPOSE_FILE"
            fi
            
            show_status "$api_key" "$STACK_NAME"
            ;;
        
        status)
            local api_key
            api_key=$(get_api_key)
            show_status "$api_key" "$STACK_NAME"
            ;;
        
        delete)
            echo -n "Tem certeza que deseja remover a stack? (s/N): "
            read confirm </dev/tty
            [[ "$confirm" =~ ^[Ss]$ ]] || exit 0
            
            local api_key
            api_key=$(get_api_key)
            
            local endpoint_id
            endpoint_id=$(get_endpoint_id "$api_key")
            
            local stack_id
            stack_id=$(get_stack_id "$api_key" "$STACK_NAME")
            
            if [[ -n "$stack_id" ]]; then
                delete_stack "$api_key" "$stack_id" "$endpoint_id"
            else
                print_warning "Stack não encontrada"
            fi
            ;;
        
        help|--help|-h)
            show_help
            ;;
        
        *)
            print_error "Comando desconhecido: $command"
            show_help
            exit 1
            ;;
    esac
    
    echo ""
    echo -e "${MAGENTA}┌───────────────────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${MAGENTA}│${NC}   ${WHITE}💝 Gostou do OmniFlow? Apoie o projeto!${NC}"
    echo -e "${MAGENTA}│${NC}   ${CYAN}🔑 Pix: ${WHITE}$PIX_KEY${NC} (CPF)"
    echo -e "${MAGENTA}└───────────────────────────────────────────────────────────────────────────┘${NC}"
    echo ""
}

main "$@"
