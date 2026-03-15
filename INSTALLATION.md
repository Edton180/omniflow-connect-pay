# 📦 Guia de Instalação - OmniFlow v9.6.0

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

### Para Desenvolvimento Local (Linux/macOS)
- Node.js 20 LTS (obrigatório)
- npm 10+ ou Bun
- 4GB RAM disponível
- 10GB de espaço em disco

### Para Desenvolvimento Local (Windows)
- Windows 10+ com PowerShell 5.1+
- Node.js 20 LTS (obrigatório)
- Git para Windows
- Docker Desktop (opcional, para testes com containers)
- Ou WSL2 com Ubuntu 22.04

### Para cPanel/Hospedagem Compartilhada
- Node.js 20+ (local para build)
- 2GB de espaço em disco
- Acesso ao terminal SSH (recomendado)

---

## 🚀 Instalação Rápida (Recomendado)

### Instalador Automático v9.6.0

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

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                 📦 OMNIFLOW CONNECT PAY - INSTALADOR v9.6.0                  ║
╠══════════════════════════════════════════════════════════════════════════════╣
║                                                                              ║
║   🖥️  [1] VPS / Cloud Server                                 ⭐ RECOMENDADO ║
║       Instalação completa com Docker, Nginx, PM2, SSL, Backups              ║
║                                                                              ║
║   🐳  [2] Apenas Docker Compose                                              ║
║       Instalação rápida apenas com Docker (sem Nginx/SSL)                    ║
║                                                                              ║
║   💻  [3] Localhost (Desenvolvimento)                                        ║
║       Configuração para desenvolvimento local                                ║
║                                                                              ║
║   🌐  [4] cPanel / Hospedagem Compartilhada                                  ║
║       Instruções passo a passo para upload manual                            ║
║                                                                              ║
║   📀  [5] VirtualBox (Teste/Staging)                                         ║
║       Instalação em máquina virtual                                          ║
║                                                                              ║
║   🐳  [6] Apenas Portainer                                                   ║
║       Instala Docker + Docker Compose + Portainer (gerenciamento)            ║
║                                                                              ║
║   🔍  [7] Diagnóstico do Sistema                                             ║
║       Verificar problemas e status dos serviços                              ║
║                                                                              ║
║   ❌  [0] Sair                                                               ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
```

---

## 🪟 Instalação no Windows

### Método 1: PowerShell (Recomendado)

```powershell
# Baixar e executar o script de instalação para Windows
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/install-windows.ps1" -OutFile "install-windows.ps1"
PowerShell -ExecutionPolicy Bypass -File install-windows.ps1
```

O script:
- ✅ Verifica Node.js 20, npm e Git
- ✅ Instala dependências faltantes via `winget`
- ✅ Clona o repositório
- ✅ Configura o ambiente e inicia o servidor

### Método 2: WSL2 (Para produção local)

```powershell
# Instalar WSL2
wsl --install -d Ubuntu-22.04

# Dentro do Ubuntu WSL2:
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh --mode localhost
```

### Método 3: Manual

```powershell
# Pré-requisitos
winget install OpenJS.NodeJS.LTS
winget install Git.Git

# Reiniciar terminal, depois:
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
copy .env.example .env
npm install
npm run dev
# Acesse http://localhost:5173
```

---

## ✅ O que o Instalador v9.6.0 Faz Automaticamente

### Detecção e Instalação de Dependências

| Dependência | Ubuntu/Debian | CentOS/RHEL | Fedora | macOS | Windows |
|-------------|---------------|-------------|--------|-------|---------|
| **Git** | ✅ apt | ✅ yum | ✅ dnf | ✅ xcode-select | ✅ winget |
| **Node.js 20 LTS** | ✅ NodeSource | ✅ NodeSource | ✅ NodeSource | ✅ Homebrew | ✅ winget |
| **PM2** | ✅ npm global | ✅ npm global | ✅ npm global | ✅ npm global | ✅ npm global |
| **Docker** | ✅ docker.io | ✅ docker-ce | ✅ docker-ce | ✅ Docker Desktop | ✅ Docker Desktop |
| **Docker Compose** | ✅ v2.20+ | ✅ v2.20+ | ✅ v2.20+ | ✅ Incluído | ✅ Incluído |
| **Nginx** | ✅ apt | ✅ yum | ✅ dnf | ✅ brew | N/A |
| **Certbot** | ✅ apt | ✅ epel-release | ✅ dnf | ✅ brew | N/A |

### Dependências por Modo de Instalação

| Modo | Git | Node.js 20 | npm | Docker | Compose | Nginx | PM2 | Certbot |
|------|-----|------------|-----|--------|---------|-------|-----|---------|
| **VPS** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Portainer** | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Docker** | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Localhost** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Windows** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **VirtualBox** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## 🔧 Instalação Manual de Dependências

### Ubuntu/Debian

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget git build-essential libvips-dev
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v && npm -v
sudo npm install -g pm2
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable docker && sudo systemctl start docker
sudo apt install -y nginx certbot python3-certbot-nginx
```

### CentOS/RHEL

```bash
sudo yum update -y
sudo yum install -y curl wget git gcc make
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo yum install -y nodejs
sudo npm install -g pm2
sudo yum install -y yum-utils
sudo yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
sudo yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable docker && sudo systemctl start docker
sudo yum install -y nginx epel-release certbot python3-certbot-nginx
```

---

## 🎛️ Argumentos de Linha de Comando

```bash
sudo bash auto-install.sh [OPÇÕES]

# Exemplos:
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl
sudo bash auto-install.sh --mode docker
sudo bash auto-install.sh --mode localhost
sudo bash auto-install.sh --mode diagnose
```

| Argumento | Descrição | Valores |
|-----------|-----------|---------|
| `--mode` | Modo de instalação | `vps`, `portainer`, `docker`, `cpanel`, `localhost`, `virtualbox`, `diagnose` |
| `--domain` | Domínio para configuração | Ex: `meusite.com` |
| `--email` | Email para SSL Let's Encrypt | Ex: `admin@meusite.com` |
| `--ssl` | Instalar certificado SSL | Flag |
| `--portainer` | Incluir Portainer | Flag |
| `--repo` | URL do repositório Git | URL |
| `--help` | Mostrar ajuda | Flag |

---

## 📋 Detalhes de Cada Modo

### 1️⃣ VPS / Cloud Server (Recomendado)

**O que instala:** Git, Node.js 20 LTS, PM2, Docker CE, Nginx, Certbot, Firewall, Scripts de manutenção, Backup automático diário.

**Passos automáticos:**
1. Coleta domínio e email
2. Instala todas as dependências
3. Clona repositório em `/opt/omniflow`
4. Build da aplicação (`npm run build`)
5. Configura PM2 com ecosystem.config.js
6. Configura Nginx com rate limiting e headers de segurança
7. Obtém certificado SSL via Let's Encrypt
8. Configura backup automático às 3h da manhã
9. Cria scripts de manutenção globais

### 2️⃣ Docker Compose

Instala Docker CE + Compose e executa `docker-compose up -d --build`.

### 3️⃣ Localhost (Desenvolvimento)

Clona, instala dependências e exibe instruções para `npm run dev`.

### 4️⃣ cPanel / Hospedagem Compartilhada

Mostra instruções passo a passo. Consulte: [MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)

### 5️⃣ VirtualBox (Teste/Staging)

Igual ao VPS, otimizado para VM. Consulte: [MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md)

### 6️⃣ Apenas Portainer

Instala Docker + Portainer CE na porta 9443.

### 7️⃣ Diagnóstico

Verificação completa de serviços, portas, disco, memória e containers.

---

## 👤 Primeiro Acesso (Super Admin)

1. Acesse a aplicação (URL ou IP)
2. Clique em **"Criar Conta"**
3. Preencha email, senha e nome
4. **O primeiro usuário se torna Super Admin automaticamente**
5. Configure Landing Page, Branding, Planos e Gateways de Pagamento
6. Crie o primeiro Tenant (empresa cliente)

---

## 🔧 Comandos de Manutenção (v9.6.0)

Após instalação via instalador automático:

```bash
omniflow-update      # Atualizar aplicação (com backup automático)
omniflow-backup      # Criar backup completo (app + .env criptografado)
omniflow-health      # Verificar saúde do sistema
omniflow-diagnose    # Diagnóstico detalhado
```

---

## 📚 Documentação Relacionada

- [README.md](README.md) - Visão geral e arquitetura
- [DEPLOY.md](DEPLOY.md) - Deploy em produção
- [QUICK_START.md](QUICK_START.md) - Início rápido
- [MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md) - cPanel
- [MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md) - VirtualBox
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) - Solução de problemas

---

**© 2024-2026 OmniFlow v9.6.0 - Todos os direitos reservados.**
