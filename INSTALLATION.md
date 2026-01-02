# 📦 Guia de Instalação - OmniFlow v8.3.0

Guia completo de instalação do OmniFlow para desenvolvimento e produção.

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

## 📋 Requisitos Mínimos

### Para VPS/Servidor
- Ubuntu 20.04+ / Debian 10+ / CentOS 7+ / Fedora 35+
- 8GB RAM (mínimo 4GB)
- 50GB de armazenamento SSD
- 2 vCPUs
- Acesso root (sudo)

### Para Desenvolvimento Local
- Node.js 20 LTS (obrigatório)
- npm 10+ ou Bun
- 4GB RAM disponível
- 10GB de espaço em disco
- macOS / Linux / Windows (WSL2)

### Para cPanel/Hospedagem Compartilhada
- Node.js 20+ (local para build)
- 2GB de espaço em disco
- Acesso ao terminal SSH (recomendado)

---

## 🚀 Instalação Rápida (Recomendado)

### Instalador Automático v8.3.0

O OmniFlow possui um instalador profissional que **detecta e instala TODAS as dependências automaticamente**:

```bash
# Método 1: Download e execução (RECOMENDADO)
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Método 2: Alternativa com curl
curl -O https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Método 3: Modo não-interativo
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl
```

### 📋 Menu de Instalação (8 opções)

O instalador v8.3.0 mostra um menu profissional com **8 opções**:

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                 📦 OMNIFLOW CONNECT PAY - INSTALADOR v8.3.0                  ║
╠══════════════════════════════════════════════════════════════════════════════╣
║                                                                              ║
║   🖥️  [1] VPS / Cloud Server                                 ⭐ RECOMENDADO ║
║       Instalação completa com Docker, Nginx, PM2, SSL, Backups              ║
║                                                                              ║
║   🐳  [2] Apenas Portainer                                                   ║
║       Instala Docker + Docker Compose + Portainer (gerenciamento)            ║
║                                                                              ║
║   📦  [3] Apenas Docker Compose                                              ║
║       Instalação rápida apenas com Docker (sem Nginx/SSL)                    ║
║                                                                              ║
║   🌐  [4] cPanel / Hospedagem Compartilhada                                  ║
║       Instruções passo a passo para upload manual                            ║
║                                                                              ║
║   💻  [5] Localhost (Desenvolvimento)                                        ║
║       Configuração para desenvolvimento local                                ║
║                                                                              ║
║   📀  [6] VirtualBox (Teste/Staging)                                         ║
║       Instalação em máquina virtual                                          ║
║                                                                              ║
║   🔍  [7] Diagnóstico do Sistema                                             ║
║       Verificar problemas e status dos serviços                              ║
║                                                                              ║
║   ❌  [0] Sair                                                               ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
```

---

## ✅ O que o Instalador v8.3.0 Faz Automaticamente

### Detecção e Instalação de Dependências

| Dependência | Ubuntu/Debian | CentOS/RHEL | Fedora | macOS |
|-------------|---------------|-------------|--------|-------|
| **Git** | ✅ apt | ✅ yum | ✅ dnf | ✅ xcode-select |
| **Node.js 20 LTS** | ✅ NodeSource | ✅ NodeSource | ✅ NodeSource | ✅ Homebrew |
| **PM2** | ✅ npm global | ✅ npm global | ✅ npm global | ✅ npm global |
| **Docker** | ✅ docker.io | ✅ docker-ce | ✅ docker-ce | ✅ Docker Desktop |
| **Docker Compose** | ✅ v2.20+ | ✅ v2.20+ | ✅ v2.20+ | ✅ Incluído |
| **Nginx** | ✅ apt | ✅ yum | ✅ dnf | ✅ brew |
| **Certbot** | ✅ apt | ✅ epel-release | ✅ dnf | ✅ brew |
| **build-essential** | ✅ apt | ✅ yum | ✅ dnf | ✅ xcode-select |
| **libvips-dev** | ✅ apt | ✅ yum | ✅ dnf | ✅ brew |

### Dependências por Modo de Instalação

| Modo | Git | Node.js 20 | npm | Docker | Compose | Nginx | PM2 | Certbot |
|------|-----|------------|-----|--------|---------|-------|-----|---------|
| **VPS** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Portainer** | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Docker** | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Localhost** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **VirtualBox** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## 🔧 Instalação Manual de Dependências

Se preferir instalar manualmente ANTES de usar o instalador:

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

## 🎛️ Argumentos de Linha de Comando

Para instalação não-interativa ou automatizada:

```bash
# Sintaxe completa
sudo bash auto-install.sh [OPÇÕES]

# Exemplos:
# VPS completo com SSL
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl

# Apenas Docker Compose
sudo bash auto-install.sh --mode docker --repo https://github.com/Edton180/omniflow-connect-pay.git

# Localhost para desenvolvimento
sudo bash auto-install.sh --mode localhost

# VPS com Portainer
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@email.com --ssl --portainer

# Executar diagnóstico
sudo bash auto-install.sh --mode diagnose
```

### Lista de Argumentos

| Argumento | Descrição | Valores |
|-----------|-----------|---------|
| `--mode` | Modo de instalação | `vps`, `portainer`, `docker`, `cpanel`, `localhost`, `virtualbox`, `diagnose` |
| `--domain` | Domínio para configuração | Ex: `meusite.com` |
| `--email` | Email para SSL Let's Encrypt | Ex: `admin@meusite.com` |
| `--ssl` | Instalar certificado SSL | Flag (sem valor) |
| `--portainer` | Incluir Portainer | Flag (sem valor) |
| `--repo` | URL do repositório Git | Ex: `https://github.com/Edton180/omniflow-connect-pay.git` |
| `--help` | Mostrar ajuda | Flag |

---

## 📋 Detalhes de Cada Modo

### 1️⃣ VPS / Cloud Server (Recomendado)

Instalação completa para produção:

**O que instala:**
- Git, Node.js 20 LTS, npm
- PM2 com ecosystem.config.js
- Docker CE + Docker Compose v2
- Nginx com configuração otimizada
- Certbot para SSL Let's Encrypt
- Firewall (UFW/Firewalld)
- Scripts de manutenção (`omniflow-backup`, `omniflow-update`, `omniflow-health`, `omniflow-diagnose`)
- Backup automático diário (cron)
- Portainer (opcional)

**Passos:**
1. Coleta domínio e email
2. Instala todas as dependências
3. Clona repositório em `/opt/omniflow`
4. Configura PM2 com ecosystem.config.js
5. Configura Nginx com rate limiting e headers de segurança
6. Obtém certificado SSL
7. Configura backup automático às 3h da manhã

---

### 2️⃣ Apenas Portainer

Para quem quer gerenciar containers via interface web:

**O que instala:**
- Docker CE + Docker Compose v2
- Portainer CE na porta 9000

**Acesso:**
```
http://SEU-IP:9000
```

---

### 3️⃣ Apenas Docker Compose

Instalação rápida sem Nginx/SSL (ideal para staging):

**O que instala:**
- Git
- Docker CE + Docker Compose v2

**O que faz:**
- Clona repositório
- Executa `docker-compose up -d --build`

---

### 4️⃣ cPanel / Hospedagem Compartilhada

O instalador mostra instruções passo a passo para upload manual:

1. Fazer build local (`npm run build`) com Node.js 20+
2. Upload da pasta `dist` via File Manager
3. Configurar `.htaccess` para SPA
4. Ativar SSL via cPanel

Consulte: [MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)

---

### 5️⃣ Localhost (Desenvolvimento)

**Pré-requisitos (instale manualmente antes):**
- Node.js 20 LTS
- npm 10+
- Git

**O que faz:**
1. Verifica Node.js 20+
2. Clona repositório
3. Instala dependências (`npm install`)
4. Inicia servidor de desenvolvimento (`npm run dev`)

**Acesso:**
```
http://localhost:5173
```

---

### 6️⃣ VirtualBox (Teste/Staging)

Igual ao VPS, mas otimizado para máquinas virtuais:

- Configurações de rede para VirtualBox
- Instruções para NAT ou Bridge Adapter
- Port forwarding automático

Consulte: [MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md)

---

### 7️⃣ Diagnóstico do Sistema

Executa verificação completa:

- Status de serviços (Docker, Nginx, PM2)
- Conectividade de rede
- Uso de disco e memória
- Verificação de portas
- Status de containers

---

## 🖥️ Instalação Manual em VPS

Se preferir instalar manualmente:

```bash
# 1. Atualize o sistema
apt update && apt upgrade -y

# 2. Instale dependências
apt install -y git curl wget nginx build-essential libvips-dev

# 3. Instale Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
apt install -y nodejs

# 4. Instale PM2
npm install -g pm2

# 5. Instale Docker
curl -fsSL https://get.docker.com | bash
systemctl enable docker
systemctl start docker

# 6. Instale Docker Compose v2
apt install -y docker-compose-plugin

# 7. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git /opt/omniflow
cd /opt/omniflow

# 8. Configure ambiente
cp .env.example .env
nano .env

# 9. Instale dependências e build
npm install
npm run build

# 10. Configure PM2
pm2 start ecosystem.config.js
pm2 startup
pm2 save
```

---

## 🌐 Instalação em cPanel (Hospedagem Compartilhada)

### Pré-requisitos
- Node.js 20+ instalado **localmente** (no seu computador)
- Acesso ao cPanel com File Manager
- Domínio configurado
- SSL ativo (Let's Encrypt gratuito via cPanel)

### Passo 1: Prepare os Arquivos (No seu computador)

```bash
# Clone o repositório localmente
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# Configure o .env
cp .env.example .env
nano .env

# Instale dependências e faça o build
npm install
npm run build

# O resultado estará na pasta 'dist'
```

### Passo 2: Upload via cPanel File Manager

1. Acesse seu cPanel
2. Vá em **File Manager**
3. Navegue até `public_html` (ou subdomínio desejado)
4. Faça upload de todos os arquivos da pasta `dist`

### Passo 3: Configure o .htaccess

Crie um arquivo `.htaccess` na raiz com:

```apache
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>

# Compressão Gzip
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css application/javascript application/json
</IfModule>

# Cache de assets
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType image/jpg "access plus 1 year"
  ExpiresByType image/jpeg "access plus 1 year"
  ExpiresByType image/gif "access plus 1 year"
  ExpiresByType image/png "access plus 1 year"
  ExpiresByType image/svg+xml "access plus 1 year"
  ExpiresByType text/css "access plus 1 month"
  ExpiresByType application/javascript "access plus 1 month"
</IfModule>

# Headers de segurança
<IfModule mod_headers.c>
  Header always set X-Content-Type-Options nosniff
  Header always set X-Frame-Options SAMEORIGIN
  Header always set X-XSS-Protection "1; mode=block"
</IfModule>
```

### Passo 4: Ative SSL

1. No cPanel, vá em **SSL/TLS Status**
2. Clique em **Run AutoSSL** ou configure Let's Encrypt

---

## 💻 Instalação em Localhost (Desenvolvimento)

### Pré-requisitos OBRIGATÓRIOS

Instale **ANTES** de usar o instalador:

```bash
# Ubuntu/Debian
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git

# macOS (com Homebrew)
brew install node@20 git

# Windows (WSL2)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git

# Verificar versão (DEVE ser 20.x.x)
node -v
npm -v
```

### Opção A: Via Instalador Automático

```bash
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
# Selecione opção 5 (Localhost)
```

### Opção B: Via Lovable (Mais Fácil)

Simplesmente acesse o projeto no Lovable:
```
https://lovable.dev/projects/bdc96e6e-0aab-497c-8a71-bacaedb7aa56
```

### Opção C: Clone Local Manual

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Configure o ambiente
cp .env.example .env
nano .env

# 3. Instale dependências
npm install

# 4. Inicie o servidor de desenvolvimento
npm run dev

# 5. Acesse http://localhost:5173
```

### Opção D: Com Docker

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Inicie com Docker Compose
docker-compose up -d

# 3. Acesse http://localhost:80
```

---

## 🗄️ Configuração do Banco de Dados

### Opção A: Lovable Cloud (Recomendado)

Se você está usando o Lovable, o banco de dados já está configurado automaticamente. Não precisa fazer nada!

### Opção B: Supabase Cloud

1. Crie conta em [supabase.com](https://supabase.com)
2. Crie novo projeto
3. Copie as credenciais:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
4. Configure no `.env`:

```env
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua-chave-anon
VITE_SUPABASE_PROJECT_ID=seu-project-id
```

---

## 👤 Setup Inicial do Sistema

### 1. Primeiro Acesso

1. Acesse `https://seu-dominio.com`
2. Clique em **Criar Conta** ou **Começar Agora**
3. Preencha seus dados (email, senha e nome completo)
4. Você será automaticamente redirecionado para a página de **Setup**
5. Clique em **Complete Setup** para ser configurado como **Super Admin**

### 2. Configure a Plataforma (Super Admin)

1. No painel Super Admin, configure:
   - **Landing Page**: Edite textos, cores e imagens
   - **Branding**: Logo e cores da marca
   - **Planos**: Configure planos e preços
   - **Gateways**: Configure gateways de pagamento

### 3. Crie Seu Primeiro Tenant

1. Vá em **Gerenciar Tenants**
2. Clique em **Novo Tenant**
3. Preencha os dados da empresa
4. Configure o plano e limites

---

## 🔄 Manutenção e Atualizações

### Comandos de Manutenção (Após instalação v8.3.0)

```bash
# Atualizar o sistema
omniflow-update

# Criar backup manual
omniflow-backup

# Verificar saúde do sistema
omniflow-health

# Diagnosticar problemas
omniflow-diagnose
```

### Atualizar Manualmente

```bash
cd /opt/omniflow
git pull origin main
npm install
npm run build
pm2 restart all
```

### PM2 - Gerenciamento de Processos

```bash
# Ver status
pm2 status

# Ver logs
pm2 logs omniflow

# Reiniciar
pm2 restart omniflow

# Monitor em tempo real
pm2 monit
```

### Backup Automático

O instalador v8.3.0 configura backup automático diário às 3h da manhã:

```bash
# Ver cron jobs configurados
crontab -l

# Backups são salvos em
ls /opt/omniflow/backups/
```

---

## 🌐 Verificação de Propagação DNS

Antes de instalar o SSL, verifique se o DNS está propagado:

```bash
# Verificar propagação
nslookup seu-dominio.com
dig seu-dominio.com

# Ou use ferramentas online:
# https://dnschecker.org
# https://whatsmydns.net
```

**Tempo de Propagação:** 4-48 horas após configurar os registros DNS.

---

## 🆘 Troubleshooting

### Problema: ENTER não funciona no menu

**Causa**: Script executado via pipe sem TTY.

**Solução:**
```bash
# ❌ Pode ter problemas
curl -s URL | bash

# ✅ RECOMENDADO - baixar e executar
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
```

### Problema: Node.js versão errada

**Sintomas:**
- Erro: "Node.js version X.X.X not supported"
- Build falha com erros de sintaxe

**Solução:**
```bash
# Remover versão antiga
sudo apt remove nodejs

# Instalar Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verificar
node -v  # Deve mostrar v20.x.x
```

### Problema: Porta já em uso

```bash
# Encontrar processo na porta
sudo lsof -i :80
sudo lsof -i :443

# Matar processo
sudo kill -9 <PID>
```

### Problema: Docker não inicia

```bash
# Verificar status
sudo systemctl status docker

# Reiniciar
sudo systemctl restart docker

# Ver logs
sudo journalctl -u docker -f
```

Consulte: [TROUBLESHOOTING.md](TROUBLESHOOTING.md)

---

## 📚 Documentação

- **[DEPLOY.md](DEPLOY.md)** - Deploy em produção
- **[MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)** - Instalação cPanel
- **[MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md)** - Instalação VirtualBox
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Solução de problemas
- **[SUPER_ADMIN_SETUP.md](SUPER_ADMIN_SETUP.md)** - Configuração Super Admin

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
