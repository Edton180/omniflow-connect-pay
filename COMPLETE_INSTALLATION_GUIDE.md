# Guia Completo de Instalação do OmniFlow v8.3.0

Este guia detalha todas as formas possíveis de instalação do OmniFlow.

---

> ⚠️ **AVISO IMPORTANTE - SEM SUPORTE TÉCNICO**
> 
> Este projeto é fornecido "como está", sem garantias. **NÃO oferecemos suporte** para instalação, configuração ou correção de bugs. Usuários devem possuir conhecimentos de programação.

---

## 💝 Apoie o Projeto

```
┌──────────────────────────────────────────────────┐
│  🔑 Pix: 046.469.472-85 (CPF)                    │
│  Qualquer valor ajuda a manter o projeto vivo!  │
└──────────────────────────────────────────────────┘
```

---

## Requisitos do Sistema

### Mínimos
- **CPU**: 2 cores
- **RAM**: 4GB
- **Disco**: 20GB SSD
- **SO**: Ubuntu 20.04+, Debian 10+, CentOS 8+, Windows 10+, macOS 10.15+

### Recomendados para Produção
- **CPU**: 4+ cores
- **RAM**: 8GB+
- **Disco**: 50GB+ SSD
- **SO**: Ubuntu 22.04 LTS

### Dependências
- **Node.js 20 LTS** (obrigatório)
- npm 10+
- Git
- Docker e Docker Compose (para produção)
- Nginx (para produção)
- PM2 (para gerenciamento de processos)
- Certbot (para SSL)

---

## Dependências por Modo de Instalação

| Modo | Git | Node.js 20 | npm | Docker | Compose | Nginx | PM2 | Certbot |
|------|-----|------------|-----|--------|---------|-------|-----|---------|
| VPS | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Portainer | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Docker | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Localhost | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| cPanel | ✅ (local) | ✅ (local) | ✅ (local) | ❌ | ❌ | ❌ | ❌ | ❌ |
| VirtualBox | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## Instalação Automática v8.3.0 (Recomendado)

```bash
# Download e execução
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
```

### Argumentos CLI

```bash
--mode [vps|portainer|docker|cpanel|localhost|virtualbox|diagnose]
--domain DOMAIN
--email EMAIL
--ssl
--portainer
--repo URL
--help
```

---

## Instalação Manual de Dependências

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

# Instalar PM2
sudo npm install -g pm2

# Instalar Docker
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable docker
sudo systemctl start docker

# Instalar Nginx
sudo apt install -y nginx

# Instalar Certbot
sudo apt install -y certbot python3-certbot-nginx
```

---

## Instalação Local (Desenvolvimento)

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Configure ambiente
cp .env.example .env
nano .env

# 3. Instale dependências
npm install

# 4. Inicie o servidor
npm run dev

# 5. Acesse http://localhost:5173
```

---

## Comandos de Manutenção v8.3.0

```bash
omniflow-update      # Atualizar aplicação
omniflow-backup      # Criar backup
omniflow-health      # Verificar saúde do sistema
omniflow-diagnose    # Diagnosticar problemas
```

---

## Documentação Relacionada

- [INSTALLATION.md](./INSTALLATION.md) - Guia detalhado
- [DEPLOY.md](./DEPLOY.md) - Deploy em produção
- [MANUAL_INSTALL_CPANEL.md](./MANUAL_INSTALL_CPANEL.md) - cPanel
- [MANUAL_INSTALL_VIRTUALBOX.md](./MANUAL_INSTALL_VIRTUALBOX.md) - VirtualBox
- [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) - Solução de problemas

---

**© 2024-2026 OmniFlow v8.3.0**
