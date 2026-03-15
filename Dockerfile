# ========================================
# OmniFlow Connect Pay - Dockerfile v9.6.0
# Multi-stage build otimizado para produção
# ========================================

# Stage 1: Build
FROM node:20-alpine AS builder

# Instalar dependências de build para módulos nativos
RUN apk add --no-cache python3 make g++ vips-dev

WORKDIR /app

# Copiar arquivos de dependências primeiro (cache layer)
COPY package*.json ./

# Instalar dependências (npm ci para builds reproduzíveis)
RUN npm ci --only=production=false

# Copiar código fonte
COPY . .

# Build da aplicação
RUN npm run build

# ========================================
# Stage 2: Production (imagem mínima)
# ========================================
FROM nginx:alpine

# Instalar curl para healthcheck
RUN apk add --no-cache curl

# Copiar arquivos buildados
COPY --from=builder /app/dist /usr/share/nginx/html

# Copiar configuração nginx otimizada
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Criar diretório para logs
RUN mkdir -p /var/log/nginx && \
    chown -R nginx:nginx /var/log/nginx

# Expor porta 80 (e 443 para SSL)
EXPOSE 80 443

# Health check melhorado
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost/health || exit 1

# Labels para documentação
LABEL maintainer="OmniFlow Team" \
      version="9.6.0" \
      description="OmniFlow Connect Pay - Sistema de Atendimento Omnichannel"

# Iniciar nginx em foreground
CMD ["nginx", "-g", "daemon off;"]
