# 🚀 Guia de Deploy - OmniFlow v8.3.0

Documentação completa para deploy do OmniFlow em produção.

---

> ⚠️ **AVISO IMPORTANTE - SEM SUPORTE TÉCNICO**
> 
> Este projeto é fornecido "como está", sem garantias. **NÃO oferecemos suporte** para:
> - Instalação do sistema
> - Correção de bugs ou problemas
> - Configuração de servidores
> 
> O sistema está completo e funcional. Usuários que desejam instalar ou modificar devem possuir conhecimentos de:
> - Linux (Ubuntu/Debian/CentOS)
> - Node.js 20+ / TypeScript / React
> - Docker e Nginx
> - PostgreSQL/Supabase
> - PM2 (gerenciamento de processos)

---

## 💝 Apoie o Projeto

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 046.469.472-85 (CPF)                    │
│  Qualquer valor ajuda a manter o projeto vivo!  │
└──────────────────────────────────────────────────┘
```

---

## 📋 Índice

1. [Pré-requisitos](#pré-requisitos)
2. [Instalação de Dependências](#instalação-de-dependências)
3. [Configuração do Backend](#configuração-do-backend)
4. [Deploy do Frontend](#deploy-do-frontend)
5. [Configuração via Docker](#configuração-via-docker)
6. [Configuração PM2](#configuração-pm2)
7. [Variáveis de Ambiente](#variáveis-de-ambiente)
8. [Comandos de Manutenção](#comandos-de-manutenção)
9. [Troubleshooting](#troubleshooting)

---

## 🛠️ Pré-requisitos

### Software Necessário

| Dependência | Versão | Obrigatório |
|-------------|--------|-------------|
| **Node.js** | 20 LTS | ✅ |
| **npm** | 10+ | ✅ |
| **Git** | 2.30+ | ✅ |
| **Docker** | 24+ | ⚠️ Para produção |
| **Docker Compose** | v2.20+ | ⚠️ Para produção |
| **Nginx** | 1.18+ | ⚠️ Para produção |
| **PM2** | 5+ | ⚠️ Para produção |
| **Certbot** | 2+ | ⚠️ Para SSL |

### Requisitos de Hardware

| Ambiente | RAM | CPU | Disco |
|----------|-----|-----|-------|
| Desenvolvimento | 4GB | 2 cores | 10GB |
| Produção | 8GB | 4 cores | 50GB SSD |

### Portas Necessárias

- `22` - SSH
- `80` - HTTP
- `443` - HTTPS
- `5173` - Frontend (desenvolvimento)
- `9000` - Portainer (opcional)

---

## 📦 Instalação de Dependências

### Ubuntu/Debian

```bash
# Atualizar sistema
sudo apt update && sudo apt upgrade -y

# Instalar dependências base
sudo apt install -y curl wget git build-essential libvips-dev

# Instalar Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verificar versão
node -v  # Deve mostrar v20.x.x
npm -v

# Instalar PM2
sudo npm install -g pm2

# Instalar Docker
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable docker
sudo systemctl start docker
sudo usermod -aG docker $USER

# Instalar Nginx
sudo apt install -y nginx

# Instalar Certbot (SSL)
sudo apt install -y certbot python3-certbot-nginx
```

### CentOS/RHEL

```bash
# Atualizar sistema
sudo yum update -y

# Instalar dependências base
sudo yum install -y curl wget git gcc make

# Instalar Node.js 20 LTS
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo yum install -y nodejs

# Instalar PM2
sudo npm install -g pm2

# Instalar Docker
sudo yum install -y yum-utils
sudo yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
sudo yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable docker
sudo systemctl start docker

# Instalar Nginx
sudo yum install -y nginx

# Instalar Certbot
sudo yum install -y epel-release
sudo yum install -y certbot python3-certbot-nginx
```

---

## 🗄️ 1. Configuração do Backend

### Opção A: Lovable Cloud (Recomendado)

Se você está usando o Lovable, o backend já está configurado automaticamente. O Lovable Cloud inclui:
- Banco de dados PostgreSQL
- Edge Functions
- Storage para arquivos
- Realtime WebSocket
- Autenticação

### Opção B: Supabase Cloud

1. Acesse [supabase.com](https://supabase.com) e crie uma conta
2. Crie um novo projeto
3. Salve as credenciais:
   - `Project URL`
   - `anon public key`
   - `service_role key`

4. Execute as migrations:

```bash
# No seu terminal local
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
```

Copie todo o conteúdo de cada arquivo em `supabase/migrations/` e execute no SQL Editor.

---

## 🌐 2. Deploy do Frontend

### Deploy em VPS (Nginx + PM2) - Recomendado

```bash
# Na VPS - Conectar via SSH
ssh root@seu-ip-servidor

# Atualizar e instalar dependências
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx nodejs npm git build-essential

# Instalar Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Instalar PM2
sudo npm install -g pm2

# Clone o repositório
cd /opt
git clone https://github.com/Edton180/omniflow-connect-pay.git omniflow
cd omniflow

# Configurar ambiente
cp .env.example .env
nano .env

# Instalar e build
npm install
npm run build

# Configurar PM2
pm2 start ecosystem.config.js
pm2 startup
pm2 save
```

### Arquivo ecosystem.config.js

Crie o arquivo `/opt/omniflow/ecosystem.config.js`:

```javascript
module.exports = {
  apps: [{
    name: 'omniflow',
    script: 'npm',
    args: 'run preview',
    cwd: '/opt/omniflow',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 4173
    }
  }]
};
```

### Configuração Nginx com Rate Limiting

Crie `/etc/nginx/sites-available/omniflow`:

```nginx
# Rate limiting
limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;
limit_req_zone $binary_remote_addr zone=general_limit:10m rate=30r/s;

server {
    listen 80;
    server_name seu-dominio.com www.seu-dominio.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name seu-dominio.com www.seu-dominio.com;

    # SSL (será configurado pelo Certbot)
    ssl_certificate /etc/letsencrypt/live/seu-dominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/seu-dominio.com/privkey.pem;

    # SSL Security
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256;
    ssl_prefer_server_ciphers off;

    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml;

    # Proxy para PM2
    location / {
        limit_req zone=general_limit burst=50 nodelay;
        proxy_pass http://127.0.0.1:4173;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # API rate limiting mais restritivo
    location /api/ {
        limit_req zone=api_limit burst=20 nodelay;
        proxy_pass http://127.0.0.1:4173;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Cache de assets estáticos
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        proxy_pass http://127.0.0.1:4173;
    }
}
```

Ative a configuração:

```bash
sudo ln -s /etc/nginx/sites-available/omniflow /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### Instalar SSL com Let's Encrypt

```bash
# Verificar propagação DNS primeiro
nslookup seu-dominio.com

# Instalar certificado
sudo certbot --nginx -d seu-dominio.com -d www.seu-dominio.com

# Testar renovação automática
sudo certbot renew --dry-run
```

---

## 🐳 3. Configuração via Docker

### docker-compose.yml (Produção)

```yaml
version: '3.8'

services:
  frontend:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "80:80"
      - "443:443"
    environment:
      - NODE_ENV=production
      - VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
      - VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}
    restart: always
    networks:
      - app-network
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:80"]
      interval: 30s
      timeout: 10s
      retries: 3

networks:
  app-network:
    driver: bridge
```

Inicie:
```bash
docker compose up -d

# Verifique os logs
docker logs frontend -f

# Verificar status
docker compose ps
```

---

## ⚙️ 4. Configuração PM2

### Comandos Básicos

```bash
# Ver status
pm2 status

# Ver logs
pm2 logs omniflow

# Reiniciar aplicação
pm2 restart omniflow

# Recarregar sem downtime
pm2 reload omniflow

# Monitor em tempo real
pm2 monit

# Configurar startup
pm2 startup
pm2 save
```

### ecosystem.config.js Avançado

```javascript
module.exports = {
  apps: [{
    name: 'omniflow',
    script: 'npm',
    args: 'run preview',
    cwd: '/opt/omniflow',
    instances: 'max',  // Cluster mode
    exec_mode: 'cluster',
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    error_file: '/var/log/pm2/omniflow-error.log',
    out_file: '/var/log/pm2/omniflow-out.log',
    log_file: '/var/log/pm2/omniflow-combined.log',
    time: true,
    env: {
      NODE_ENV: 'production',
      PORT: 4173
    }
  }]
};
```

---

## 🔐 5. Variáveis de Ambiente

### Frontend (.env)

```env
# Lovable Cloud / Supabase
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua-chave-publica
VITE_SUPABASE_PROJECT_ID=seu-project-id

# Produção
NODE_ENV=production
```

### Secrets (Edge Functions)

Configure os secrets no painel do backend:

```env
# Pagamentos
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
MERCADOPAGO_ACCESS_TOKEN=APP_USR-...
ASAAS_API_KEY=$aact_...

# Mensageria (se necessário)
RESEND_API_KEY=re_...
```

---

## 🔧 6. Comandos de Manutenção

### Após Instalação v8.3.0

```bash
# Atualizar aplicação
omniflow-update

# Criar backup
omniflow-backup

# Verificar saúde do sistema
omniflow-health

# Diagnosticar problemas
omniflow-diagnose
```

### Comandos Manuais

```bash
# Atualizar
cd /opt/omniflow
git pull origin main
npm install
npm run build
pm2 restart omniflow

# Backup
tar -czf backup-$(date +%Y%m%d).tar.gz /opt/omniflow

# Ver logs
pm2 logs omniflow --lines 100
sudo tail -f /var/log/nginx/error.log
```

---

## 🔍 7. Testando a Instalação

### Teste o Frontend
```bash
curl https://seu-dominio.com
```

### Verifique SSL
```bash
curl -vI https://seu-dominio.com 2>&1 | grep "SSL"
```

### Teste Edge Functions
```bash
curl -X POST https://seu-projeto.supabase.co/functions/v1/test-ai-provider \
  -H "Authorization: Bearer SEU_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"provider": "lovable"}'
```

---

## 📊 8. Monitoramento

### Logs do Sistema

```bash
# PM2
pm2 logs omniflow

# Nginx
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# Sistema
sudo journalctl -f

# Docker
docker logs frontend -f
```

### Métricas

Use ferramentas como:
- PM2 Plus (pm2.io)
- Lovable Analytics
- Google Analytics
- Sentry para erros

---

## 🔧 9. Troubleshooting

### Frontend não carrega
```bash
# Verifique os logs do Nginx
sudo tail -f /var/log/nginx/error.log

# Verifique PM2
pm2 status
pm2 logs omniflow

# Verifique se o build foi feito
ls -la dist/

# Reconstrua se necessário
npm run build
pm2 restart omniflow
```

### Erro de CORS
Configure no Nginx:
```nginx
add_header Access-Control-Allow-Origin *;
add_header Access-Control-Allow-Methods "GET, POST, PUT, DELETE, OPTIONS";
add_header Access-Control-Allow-Headers "Authorization, Content-Type";
```

### Porta já em uso
```bash
sudo lsof -i :80
sudo lsof -i :443
sudo kill -9 <PID>
```

---

## 🔄 10. Atualizações

### Atualização Automática (v8.3.0)
```bash
omniflow-update
```

### Atualização Manual
```bash
cd /opt/omniflow
git pull origin main
npm install
npm run build
pm2 restart omniflow
sudo systemctl reload nginx
```

---

## 💝 Apoie o Projeto

```
┌────────────────────────────────────────────────────────────────┐
│                                                                │
│   🔑 PIX: 046.469.472-85 (CPF)                                 │
│                                                                │
│   Sua doação ajuda a manter este projeto open source!          │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

---

**© 2024-2026 OmniFlow v8.3.0 - Todos os direitos reservados.**
