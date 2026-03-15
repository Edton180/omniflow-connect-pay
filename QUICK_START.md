# 🚀 Quick Start - OmniFlow v9.6.0

Guia rápido para iniciar com o OmniFlow em menos de 10 minutos.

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

## 📋 Requisitos

- **Node.js 20 LTS** (obrigatório)
- npm 10+
- Git
- Navegador moderno (Chrome, Firefox, Edge, Safari)

### Verificar Node.js

```bash
node -v  # Deve mostrar v20.x.x
npm -v   # Deve mostrar 10.x.x

# Se não tiver Node.js 20:
# Ubuntu/Debian:
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Windows (PowerShell):
winget install OpenJS.NodeJS.LTS

# macOS:
brew install node@20
```

---

## ⚡ Instalação Rápida

### Método 1: Lovable (Zero Configuração)

1. Acesse o projeto no Lovable
2. Clique em "Fork" para criar sua cópia
3. O sistema já estará funcionando com banco de dados, autenticação e storage
4. Clique em "Share → Publish" para publicar

### Método 2: Instalador Automático v9.6.0 (Linux VPS)

```bash
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
# Escolha a opção desejada no menu (1-7)
```

### Método 3: Windows (PowerShell)

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/install-windows.ps1" -OutFile "install-windows.ps1"
PowerShell -ExecutionPolicy Bypass -File install-windows.ps1
```

### Método 4: Desenvolvimento Local (Manual)

```bash
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
cp .env.example .env
npm install
npm run dev
# Acesse http://localhost:5173
```

### Método 5: Docker (Produção)

```bash
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
docker compose up -d --build
# Acesse http://localhost:80
```

---

## 👤 Primeiro Acesso

1. Acesse a aplicação
2. Clique em **"Criar Conta"**
3. Preencha email, senha (mínimo 6 caracteres), nome completo
4. **O primeiro usuário será automaticamente Super Admin**

---

## ⚙️ Configuração Inicial (Super Admin)

### 1. Configurar Landing Page
- Dashboard → Editor Landing Page → Personalizar textos, cores, banners

### 2. Configurar Branding (Marca Branca)
- Dashboard → Branding → Upload logo, cores, nome do sistema

### 3. Criar Planos
- Dashboard → Planos → Novo Plano (Básico, Profissional, Enterprise)

### 4. Configurar Gateways de Pagamento
- Dashboard → Pagamentos → Ativar Stripe, Mercado Pago, ASAAS ou PayPal

### 5. Criar Primeiro Tenant (Empresa)
- Dashboard → Gerenciar Tenants → Novo Tenant

---

## 📱 Canais de Atendimento

| Canal | Configuração |
|-------|-------------|
| **WhatsApp** | Meta Business → Access Token + Phone Number ID → Canais → WhatsApp |
| **Telegram** | @BotFather → Token do Bot → Canais → Telegram (webhook automático) |
| **Email** | Canais → Email → SMTP (host, porta, user, senha) |
| **Instagram** | Meta Developers → Graph API → Canais → Instagram |
| **WebChat** | Canais → WebChat → Copiar snippet JS para seu site |

---

## 🤖 Configurar IA

O OmniFlow usa **Lovable AI** por padrão (sem API key necessária). Para outros provedores: Configurações → Chatbot/IA → Selecionar provedor → API Key.

---

## ✅ Checklist de Verificação

- [ ] Node.js 20 LTS instalado
- [ ] Conta criada e logado como Super Admin
- [ ] Landing page personalizada
- [ ] Logo e cores configuradas
- [ ] Pelo menos um plano criado
- [ ] Gateway de pagamento configurado
- [ ] Primeiro tenant criado
- [ ] Pelo menos um canal ativo

---

## 🔧 Comandos de Manutenção (v9.6.0)

```bash
omniflow-update      # Atualizar sistema
omniflow-backup      # Criar backup
omniflow-health      # Verificar saúde
omniflow-diagnose    # Diagnosticar problemas
```

---

## 🆘 Problemas Comuns

| Problema | Solução |
|----------|---------|
| Não consigo criar conta | Verifique email válido e senha 6+ caracteres |
| Página em branco após login | Limpe cache do navegador ou tente modo anônimo |
| Erro ao conectar banco | Se Lovable: já configurado. Se self-hosted: verifique `.env` |
| Node.js version not supported | Instale Node.js 20 LTS |
| Erro 502 Bad Gateway | Verifique `pm2 status` e `pm2 logs omniflow` |

---

## 📚 Próximos Passos

- [Guia Completo de Instalação](INSTALLATION.md)
- [Deploy em Produção](DEPLOY.md)
- [Configuração de Webhooks](WEBHOOK_SETUP_GUIDE.md)
- [Personalização de Marca](BRANDING_GUIDE.md)
- [Troubleshooting](TROUBLESHOOTING.md)

---

**© 2024-2026 OmniFlow v9.6.0 - Todos os direitos reservados.**
