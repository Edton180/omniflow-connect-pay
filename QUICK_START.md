# 🚀 Quick Start - OmniFlow v8.3.0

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
- Navegador moderno (Chrome, Firefox, Edge, Safari)
- Conexão com internet

### Verificar Node.js

```bash
node -v  # Deve mostrar v20.x.x
npm -v   # Deve mostrar 10.x.x

# Se não tiver Node.js 20:
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

---

## ⚡ Instalação Rápida

### Método 1: Lovable (Mais Fácil - Zero Configuração)

1. Acesse o projeto no Lovable
2. Clique em "Fork" para criar sua cópia
3. O sistema já estará funcionando com banco de dados, autenticação e storage configurados
4. Clique em "Share → Publish" para publicar

### Método 2: Instalador Automático v8.3.0 (VPS)

```bash
# Download e execução
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Escolha a opção desejada no menu (1-7)
```

### Método 3: Desenvolvimento Local

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Configure o ambiente
cp .env.example .env

# 3. Instale dependências
npm install

# 4. Inicie o servidor de desenvolvimento
npm run dev

# 5. Acesse http://localhost:5173
```

### Método 4: Docker (Produção)

```bash
# 1. Clone o repositório
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# 2. Inicie com Docker
docker-compose up -d --build

# 3. Acesse http://localhost:80
```

---

## 👤 Primeiro Acesso

1. Acesse a aplicação
2. Clique em **"Criar Conta"** ou **"Começar Agora"**
3. Preencha seus dados:
   - Email
   - Senha (mínimo 6 caracteres)
   - Nome completo
4. Confirme a criação da conta
5. **O primeiro usuário será automaticamente Super Admin**

---

## ⚙️ Configuração Inicial (Super Admin)

Após criar sua conta e fazer login:

### 1. Configurar Landing Page
- Acesse **Dashboard → Editor Landing Page**
- Personalize textos, cores e imagens
- Salve as alterações

### 2. Configurar Branding
- Acesse **Dashboard → Branding**
- Faça upload do logo
- Configure cores primárias e secundárias
- Defina o nome do sistema

### 3. Criar Planos
- Acesse **Dashboard → Planos**
- Clique em **"Novo Plano"**
- Configure:
  - Nome (ex: Básico, Profissional, Enterprise)
  - Preço mensal
  - Limite de usuários
  - Limite de tickets
  - Features incluídas

### 4. Configurar Gateways de Pagamento
- Acesse **Dashboard → Pagamentos**
- Ative os gateways desejados:
  - **Stripe**: Para pagamentos internacionais
  - **Mercado Pago**: Para PIX, cartão e boleto
  - **ASAAS**: Gateway brasileiro completo
  - **PayPal**: Pagamentos globais
- Configure as API keys de cada gateway

### 5. Criar Primeiro Tenant (Empresa)
- Acesse **Dashboard → Gerenciar Tenants**
- Clique em **"Novo Tenant"**
- Preencha:
  - Nome da empresa
  - Slug (URL única)
  - Plano selecionado
- Crie o primeiro usuário admin do tenant

---

## 📱 Canais de Atendimento

### WhatsApp Business API
1. Configure uma conta no Meta Business
2. Obtenha o access token e phone number ID
3. Em **Canais**, adicione novo canal WhatsApp
4. Configure o webhook URL fornecido

### Telegram
1. Crie um bot no @BotFather
2. Copie o token do bot
3. Em **Canais**, adicione novo canal Telegram
4. O webhook é configurado automaticamente

### Email
1. Em **Canais**, adicione novo canal Email
2. Configure SMTP:
   - Host (ex: smtp.gmail.com)
   - Porta (465 ou 587)
   - Usuário e senha

---

## 🤖 Configurar IA

O OmniFlow usa **Lovable AI** por padrão, que não requer API key.

Para usar outros provedores:
1. Acesse **Configurações → Chatbot/IA**
2. Selecione o provedor (OpenAI, Google, xAI)
3. Insira a API key
4. Configure o tom e comportamento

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

## 🔧 Comandos de Manutenção (v8.3.0)

Após instalar via instalador automático:

```bash
# Atualizar sistema
omniflow-update

# Criar backup
omniflow-backup

# Verificar saúde
omniflow-health

# Diagnosticar problemas
omniflow-diagnose
```

---

## 🆘 Problemas Comuns

### "Não consigo criar conta"
- Verifique se o email é válido
- A senha deve ter pelo menos 6 caracteres

### "Página em branco após login"
- Limpe o cache do navegador
- Tente em modo anônimo/privado

### "Erro ao conectar banco de dados"
- Se usando Lovable: já está configurado automaticamente
- Se self-hosted: verifique as variáveis de ambiente

### "Node.js version not supported"
- Instale Node.js 20 LTS:
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

---

## 📚 Próximos Passos

- [Guia Completo de Instalação](INSTALLATION.md)
- [Deploy em Produção](DEPLOY.md)
- [Configuração de Webhooks](WEBHOOK_SETUP_GUIDE.md)
- [Personalização de Marca](BRANDING_GUIDE.md)
- [Troubleshooting](TROUBLESHOOTING.md)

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
