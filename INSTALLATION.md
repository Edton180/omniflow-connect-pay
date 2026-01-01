# 📦 Guia de Instalação - OmniFlow v6.0

Guia completo de instalação do OmniFlow para desenvolvimento e produção.

---

## 💝 Apoie o Projeto

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 04646947285 (CPF)                       │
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
- Node.js 18+ ou Bun
- 4GB RAM disponível
- 10GB de espaço em disco
- macOS / Linux / Windows (WSL2)

### Para cPanel/Hospedagem Compartilhada
- Node.js 18+ (via cPanel Node.js Selector)
- 2GB de espaço em disco
- Acesso ao terminal SSH (recomendado)

---

## 🚀 Instalação Rápida (Recomendado)

### Instalador Automático v6.0

O OmniFlow possui um instalador profissional que **detecta e instala TODAS as dependências automaticamente**:

```bash
# Método 1: Uma linha (Recomendado)
curl -sSL https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh | sudo bash

# Método 2: Download e execução
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
```

### 📋 Menu de Instalação

O instalador mostra um menu profissional com 6 opções:

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                         📦 SELECIONE O TIPO DE INSTALAÇÃO                    ║
╠══════════════════════════════════════════════════════════════════════════════╣
║                                                                              ║
║   🖥️  [1] VPS / Servidor Dedicado                           ⭐ RECOMENDADO  ║
║       Instalação completa com Docker, Nginx, SSL, Backups                    ║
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
║   ❌  [0] Sair                                                               ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
```

---

## ✅ O que o Instalador v6.0 Faz Automaticamente

### Detecção e Instalação de Dependências

| Dependência | Ubuntu/Debian | CentOS/RHEL | Fedora | macOS |
|-------------|---------------|-------------|--------|-------|
| **Git** | ✅ apt | ✅ yum | ✅ dnf | ✅ xcode-select |
| **Node.js 18** | ✅ NodeSource | ✅ NodeSource | ✅ NodeSource | ✅ Homebrew |
| **Docker** | ✅ docker.io | ✅ docker-ce | ✅ docker-ce | ✅ Docker Desktop |
| **Docker Compose** | ✅ v2.20+ | ✅ v2.20+ | ✅ v2.20+ | ✅ Incluído |
| **Nginx** | ✅ apt | ✅ yum | ✅ dnf | ✅ brew |
| **Certbot** | ✅ apt | ✅ epel-release | ✅ dnf | ✅ brew |

### Dependências por Modo de Instalação

| Modo | Git | Node.js | npm | Docker | Compose | Nginx | Certbot |
|------|-----|---------|-----|--------|---------|-------|---------|
| **VPS** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Portainer** | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ |
| **Docker** | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ |
| **Localhost** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **VirtualBox** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## 🎛️ Argumentos de Linha de Comando

Para instalação não-interativa ou automatizada:

```bash
# Sintaxe completa
curl -sSL URL/auto-install.sh | sudo bash -s -- [OPÇÕES]

# Exemplos:
# VPS completo com SSL
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl

# Apenas Docker Compose
sudo bash auto-install.sh --mode docker --repo https://github.com/user/repo.git

# Localhost para desenvolvimento
sudo bash auto-install.sh --mode localhost

# VPS com Portainer
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@email.com --ssl --portainer
```

### Lista de Argumentos

| Argumento | Descrição | Valores |
|-----------|-----------|---------|
| `--mode` | Modo de instalação | `vps`, `portainer`, `docker`, `cpanel`, `localhost`, `virtualbox` |
| `--domain` | Domínio para configuração | Ex: `meusite.com` |
| `--email` | Email para SSL Let's Encrypt | Ex: `admin@meusite.com` |
| `--ssl` | Instalar certificado SSL | Flag (sem valor) |
| `--portainer` | Incluir Portainer | Flag (sem valor) |
| `--repo` | URL do repositório Git | Ex: `https://github.com/user/repo.git` |
| `--help` | Mostrar ajuda | Flag |

---

## 📋 Detalhes de Cada Modo

### 1️⃣ VPS / Servidor Dedicado (Recomendado)

Instalação completa para produção:

**O que instala:**
- Git, Node.js 18 LTS, npm
- Docker CE + Docker Compose v2
- Nginx com configuração otimizada
- Certbot para SSL Let's Encrypt
- Firewall (UFW/Firewalld)
- Scripts de manutenção (`omniflow-backup`, `omniflow-update`, `omniflow-health`)
- Backup automático diário (cron)
- Portainer (opcional)

**Passos:**
1. Coleta domínio e email
2. Instala todas as dependências
3. Clona repositório em `/opt/omniflow`
4. Configura Nginx com rate limiting e headers de segurança
5. Obtém certificado SSL
6. Inicia containers com Docker Compose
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

1. Fazer build local (`npm run build`)
2. Upload da pasta `dist` via File Manager
3. Configurar `.htaccess` para SPA
4. Ativar SSL via cPanel

Consulte: [MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)

---

### 5️⃣ Localhost (Desenvolvimento)

**O que instala automaticamente:**
- Git (se não existir)
- Node.js 18 LTS (se não existir ou versão antiga)
- npm (junto com Node.js)

**O que faz:**
1. Clona repositório
2. Instala dependências (`npm install`)
3. Inicia servidor de desenvolvimento (`npm run dev`)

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

## 🖥️ Instalação Manual em VPS

Se preferir instalar manualmente:

```bash
# 1. Atualize o sistema
apt update && apt upgrade -y

# 2. Instale dependências
apt install -y git curl wget nginx

# 3. Instale Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
apt install -y nodejs

# 4. Instale Docker
curl -fsSL https://get.docker.com | bash
systemctl enable docker
systemctl start docker

# 5. Instale Docker Compose v2
apt install -y docker-compose-plugin

# 6. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git /opt/omniflow
cd /opt/omniflow

# 7. Configure ambiente
cp .env.example .env
nano .env

# 8. Build e inicie
docker-compose up -d --build
```

---

## 🌐 Instalação em cPanel (Hospedagem Compartilhada)

### Pré-requisitos
- Acesso ao cPanel com Node.js Selector
- Domínio configurado
- SSL ativo (Let's Encrypt gratuito via cPanel)

### Passo 1: Prepare os Arquivos

```bash
# No seu computador local
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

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

### Opção A: Via Instalador Automático

```bash
curl -sSL https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh | bash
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

# 2. Instale dependências
npm install

# 3. Inicie o servidor de desenvolvimento
npm run dev

# 4. Acesse http://localhost:5173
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

### Scripts de Manutenção (Após instalação v6.0)

```bash
# Atualizar o sistema
omniflow-update

# Criar backup manual
omniflow-backup

# Verificar saúde do sistema
omniflow-health
```

### Atualizar Manualmente

```bash
cd /opt/omniflow
git pull origin main
docker-compose down
docker-compose up -d --build
```

### Backup Automático

O instalador v6.0 configura backup automático diário às 3h da manhã:

```bash
# Ver cron jobs configurados
crontab -l

# Backups são salvos em
ls /opt/omniflow/backups/
```

---

## 🆘 Troubleshooting

### Problema: ENTER não funciona no menu

**Causa**: Script executado via pipe sem TTY.

**Solução**:
```bash
# Em vez de:
curl -s URL | bash

# Use:
wget URL/auto-install.sh
sudo bash auto-install.sh
```

### Problema: Página em branco

**Causa**: Build não foi feito ou arquivos não foram enviados corretamente.

**Solução**:
```bash
npm run build
ls -la dist/
```

### Problema: Erro 404 em rotas

**Causa**: Servidor não está configurado para SPA.

**Solução**: Configure o `.htaccess` (Apache) ou nginx para redirecionar para `index.html`.

### Problema: "Cannot connect to database"

**Causa**: Credenciais incorretas.

**Solução**: Verifique se as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` estão corretas.

### Problema: Node.js não encontrado

**Causa**: Node.js não está instalado ou versão antiga.

**Solução**: O instalador v6.0 instala automaticamente, mas manualmente:
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

### Problema: Docker não inicia

**Solução**:
```bash
sudo systemctl start docker
sudo systemctl enable docker
```

### Mais problemas?

Consulte: [TROUBLESHOOTING.md](TROUBLESHOOTING.md)

---

## 📊 Verificação da Instalação

### Checklist Completo

- [ ] Frontend acessível
- [ ] Login funciona corretamente
- [ ] Dashboard carrega métricas
- [ ] Super Admin consegue acessar painel
- [ ] Landing page aparece corretamente
- [ ] SSL configurado (HTTPS)
- [ ] Favicon aparece na aba do navegador

### Testes Rápidos

```bash
# Teste se o site está acessível
curl -I https://seu-dominio.com

# Teste se o SSL está funcionando
curl -vI https://seu-dominio.com 2>&1 | grep "SSL"

# Verificar containers
docker-compose ps

# Verificar logs
docker-compose logs -f --tail=50
```

---

## 📞 Suporte

Se você encontrar problemas durante a instalação:

1. Execute o diagnóstico: `sudo bash scripts/diagnose.sh`
2. Verifique a seção de Troubleshooting acima
3. Consulte [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
4. Abra uma issue no GitHub

---

## 💝 Apoie o Projeto

```
┌────────────────────────────────────────────────────────────────────────────┐
│                                                                            │
│    🔑 PIX: 04646947285 (CPF)                                               │
│                                                                            │
│    Sua doação ajuda a manter este projeto open source!                     │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

---

**© 2024-2026 OmniFlow. Todos os direitos reservados.**

**Boa sorte com sua instalação! 🚀**
