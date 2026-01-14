# 🚀 OmniFlow v8.7.0 - Plataforma Multi-Tenant de Atendimento Omnichannel

<div align="center">

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-18.3-61DAFB.svg)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![Lovable](https://img.shields.io/badge/Built%20with-Lovable-ff69b4.svg)](https://lovable.dev)
[![Version](https://img.shields.io/badge/version-8.7.0-green.svg)](CHANGELOG.md)
[![Installer](https://img.shields.io/badge/Installer-v8.7.0-blue.svg)](scripts/auto-install.sh)
[![Node.js](https://img.shields.io/badge/Node.js-20%20LTS-339933.svg)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-24+-2496ED.svg)](https://docker.com/)

**Sistema empresarial completo de atendimento multi-tenant com suporte a 8+ canais de comunicação, IA integrada, pagamentos e marca branca.**

[Instalação Rápida](#-instalação-rápida) • [Documentação](#-documentação-completa) • [Features](#-features-completas) • [API Reference](#-apis-e-edge-functions) • [Contribuir](#-contribuindo)

</div>

---

## 💝 Apoie o Projeto

Se este projeto foi útil para você, considere fazer uma doação:

```
╔══════════════════════════════════════════════════════════╗
║                                                          ║
║   🔑 Pix: 046.469.472-85 (CPF)                           ║
║   💳 Qualquer valor ajuda a manter o projeto vivo!       ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
```

> ⚠️ **IMPORTANTE**: Este projeto é fornecido "como está", sem garantias ou suporte técnico. Usuários devem possuir conhecimentos de React, TypeScript, Node.js, Docker e PostgreSQL.

---

## 📋 Índice

- [Features Completas](#-features-completas)
- [Arquitetura do Sistema](#-arquitetura-do-sistema)
- [Stack Tecnológico](#️-stack-tecnológico)
- [Requisitos do Sistema](#-requisitos-do-sistema)
- [Instalação Rápida](#-instalação-rápida)
- [Configuração Inicial](#️-configuração-inicial)
- [Estrutura do Projeto](#-estrutura-do-projeto)
- [APIs e Edge Functions](#-apis-e-edge-functions)
- [Segurança](#-segurança)
- [Deploy em Produção](#-deploy-em-produção)
- [Documentação Completa](#-documentação-completa)
- [Contribuindo](#-contribuindo)
- [Roadmap](#️-roadmap)
- [Suporte](#-suporte)

---

## ✨ Features Completas

### 🏢 Multi-Tenant & Roles

| Feature | Descrição |
|---------|-----------|
| **Isolamento Completo** | Dados separados por tenant via Row Level Security (RLS) |
| **5 Níveis de Usuário** | Super Admin, Tenant Admin, Manager, Agent, User |
| **Gestão de Tenants** | CRUD completo de empresas, planos e limites |
| **Auto-provisioning** | Primeiro usuário se torna Super Admin automaticamente |
| **Subdomain/Custom Domain** | Suporte a domínios personalizados por tenant |

### 📱 Canais de Atendimento Omnichannel

| Canal | Versão API | Features |
|-------|------------|----------|
| **WhatsApp Business API** | Cloud API v24.0 | Mensagens, templates, mídia, botões, listas |
| **Evolution API** | v2.x | WhatsApp via Evolution (alternativo) |
| **Twilio WhatsApp** | Content API | SMS e WhatsApp via Twilio |
| **Telegram** | Bot API v7.2 | Mensagens, mídia, comandos, inline buttons |
| **Instagram Direct** | Graph API v21.0 | DMs, reactions, stories replies |
| **Facebook Messenger** | Platform v21.0 | Mensagens, quick replies, templates |
| **Email** | SMTP | Múltiplos provedores, templates HTML |
| **WebChat** | Widget v2 | Chat customizável para sites |

### 🎫 Sistema de Tickets Avançado

```
┌─────────────────────────────────────────────────────────────────┐
│                    FLUXO DE ATENDIMENTO                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  [Cliente] ──► [Canal] ──► [Menu/Bot] ──► [Fila] ──► [Agente]  │
│                   │            │            │           │       │
│                   ▼            ▼            ▼           ▼       │
│              [Ticket]    [IA/Chatbot]   [SLA]    [Resolução]   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

- **Status**: Novo, Em Atendimento, Pendente, Resolvido, Fechado
- **Prioridades**: Baixa, Média, Alta, Urgente (com cores e SLA)
- **Realtime**: Chat em tempo real via WebSocket
- **Mídia**: Imagens, áudios, vídeos, documentos
- **Notas Privadas**: Comunicação interna entre agentes
- **Transferência**: Entre agentes, filas ou bot
- **Bulk Actions**: Ações em massa em múltiplos tickets

### 📊 Filas & Distribuição Inteligente

| Feature | Descrição |
|---------|-----------|
| **Filas Customizáveis** | Crie filas por departamento, produto, prioridade |
| **SLA Configurável** | Tempo de resposta e resolução por fila |
| **Round-Robin** | Distribuição automática balanceada |
| **Skill-Based Routing** | Direcionamento por habilidade do agente |
| **Capacity Management** | Limite de tickets por agente |

### 💳 Pagamentos e Faturamento

| Gateway | Métodos | Features |
|---------|---------|----------|
| **Stripe** | Cartão, Link | Checkout, Subscriptions, Webhooks |
| **Mercado Pago** | PIX, Cartão, Boleto | Checkout Pro, Webhooks |
| **ASAAS** | PIX, Boleto, Cartão | Cobranças, Assinaturas |
| **PayPal** | PayPal, Cartão | Express Checkout |
| **Manual** | PIX, Transferência | Comprovantes, Aprovação |

**Sistema de Faturas**:
- Geração automática e manual
- PDF exportável
- Notificações por email/WhatsApp
- Controle de vencimentos
- Dashboard de receita (MRR, ARR, Churn)

### 🎨 Marca Branca (White Label)

```
╔════════════════════════════════════════════════════════╗
║                  CUSTOMIZAÇÃO COMPLETA                  ║
╠════════════════════════════════════════════════════════╣
║                                                        ║
║  🖼️  Logo personalizado (PNG, SVG, ICO)                ║
║  🎨  Cores primária, secundária e accent               ║
║  🌐  Domínio próprio + SSL automático                  ║
║  📄  Landing page editável (textos, imagens)           ║
║  🔔  Favicon e meta tags                               ║
║  📧  Email templates personalizados                    ║
║                                                        ║
╚════════════════════════════════════════════════════════╝
```

### 🤖 Inteligência Artificial

| Feature | Descrição | Modelos |
|---------|-----------|---------|
| **Sugestões de Resposta** | IA sugere respostas baseadas no contexto | GPT-5, Gemini |
| **Melhoria de Tom** | Ajuste de formalidade e empatia | Lovable AI |
| **Resumo de Conversa** | Síntese automática do histórico | Gemini Flash |
| **Base de Conhecimento** | Respostas baseadas em docs | RAG |
| **Chatbot Inteligente** | Atendimento automático 24/7 | Multi-model |

### 📈 Dashboard & Analytics

- **Métricas em Tempo Real**: Tickets, tempo de resposta, CSAT
- **Gráficos Interativos**: Por período, canal, agente, fila
- **Relatórios Exportáveis**: PDF, Excel, CSV
- **Performance de Agentes**: Ranking, avaliações, produtividade
- **Dashboard Financeiro**: MRR, receita, inadimplência

### 🔌 Integrações

| Integração | Descrição |
|------------|-----------|
| **n8n** | Automações via webhook |
| **Webhooks Custom** | Eventos em tempo real |
| **API REST** | Integração com sistemas externos |
| **Storage** | Upload de arquivos seguro |

---

## 🏗️ Arquitetura do Sistema

```
┌──────────────────────────────────────────────────────────────────────────┐
│                           ARQUITETURA OMNIFLOW                            │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌──────────┐  │
│  │   WhatsApp  │    │  Telegram   │    │  Instagram  │    │  WebChat │  │
│  └──────┬──────┘    └──────┬──────┘    └──────┬──────┘    └────┬─────┘  │
│         │                  │                  │                 │        │
│         └──────────────────┴─────────┬────────┴─────────────────┘        │
│                                      ▼                                    │
│                         ┌─────────────────────────┐                      │
│                         │    NGINX (Load Balancer) │                      │
│                         │    SSL + Rate Limiting   │                      │
│                         └───────────┬─────────────┘                      │
│                                     ▼                                     │
│   ┌─────────────────────────────────────────────────────────────────┐    │
│   │                      FRONTEND (React + Vite)                     │    │
│   │   ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │    │
│   │   │  Dashboard  │  │   Tickets   │  │  CRM / Contacts / Chat  │ │    │
│   │   └─────────────┘  └─────────────┘  └─────────────────────────┘ │    │
│   └─────────────────────────────────────┬───────────────────────────┘    │
│                                         ▼                                 │
│   ┌─────────────────────────────────────────────────────────────────┐    │
│   │                    LOVABLE CLOUD (Backend)                       │    │
│   │  ┌─────────────┐  ┌─────────────┐  ┌───────────────────────────┐│    │
│   │  │  Auth/RLS   │  │  Realtime   │  │      Edge Functions       ││    │
│   │  │  (Supabase) │  │ (WebSocket) │  │  (webhooks, AI, payments) ││    │
│   │  └─────────────┘  └─────────────┘  └───────────────────────────┘│    │
│   │  ┌─────────────┐  ┌─────────────┐                               │    │
│   │  │  Storage    │  │ PostgreSQL  │                               │    │
│   │  │  (Files)    │  │    (RLS)    │                               │    │
│   │  └─────────────┘  └─────────────┘                               │    │
│   └─────────────────────────────────────────────────────────────────┘    │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

### Diagrama de Fluxo de Mensagem

```
Cliente envia mensagem
         │
         ▼
┌─────────────────┐
│   Canal (API)   │ ── WhatsApp / Telegram / etc.
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│    Webhook      │ ── Edge Function valida e processa
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Contato existe?│
└────────┬────────┘
         │
    ┌────┴────┐
    ▼         ▼
   SIM       NÃO
    │         │
    │    ┌────┴────┐
    │    │  Cria   │
    │    │ Contato │
    │    └────┬────┘
    │         │
    └────┬────┘
         ▼
┌─────────────────┐
│ Ticket aberto?  │
└────────┬────────┘
         │
    ┌────┴────┐
    ▼         ▼
   SIM       NÃO
    │         │
    │    ┌────┴────┐
    │    │  Cria   │
    │    │ Ticket  │
    │    └────┬────┘
    │         │
    └────┬────┘
         ▼
┌─────────────────┐
│ Salva mensagem  │
│ Notifica agente │
│ Atualiza UI     │
└─────────────────┘
```

---

## 🛠️ Stack Tecnológico

### Frontend

| Tecnologia | Versão | Uso |
|------------|--------|-----|
| **React** | 18.3.x | Framework UI |
| **TypeScript** | 5.x | Tipagem estática |
| **Vite** | 5.x | Build tool |
| **TailwindCSS** | 3.4.x | Estilização |
| **shadcn/ui** | Latest | Componentes |
| **React Query** | 5.x | Data fetching |
| **React Router** | 6.x | Roteamento |
| **React Hook Form** | 7.x | Formulários |
| **Zod** | 3.x | Validação |
| **Recharts** | 2.x | Gráficos |
| **Lucide** | 0.x | Ícones |

### Backend (Lovable Cloud)

| Tecnologia | Uso |
|------------|-----|
| **PostgreSQL 15+** | Banco de dados |
| **Row Level Security** | Isolamento multi-tenant |
| **Edge Functions (Deno)** | Serverless functions |
| **Realtime** | WebSocket para chat |
| **Storage** | Upload de arquivos |
| **Auth** | Autenticação |

### Infraestrutura

| Tecnologia | Versão | Uso |
|------------|--------|-----|
| **Node.js** | 20 LTS | Runtime |
| **Docker** | 24+ | Containerização |
| **Docker Compose** | 2.20+ | Orquestração |
| **Nginx** | Latest | Reverse proxy |
| **PM2** | Latest | Process manager |
| **Let's Encrypt** | - | SSL/TLS |

---

## 📋 Requisitos do Sistema

### Servidor de Produção (VPS/Cloud)

| Requisito | Mínimo | Recomendado |
|-----------|--------|-------------|
| **CPU** | 2 vCPUs | 4+ vCPUs |
| **RAM** | 4GB | 8GB+ |
| **Disco** | 40GB SSD | 80GB+ SSD |
| **OS** | Ubuntu 20.04 | Ubuntu 22.04 LTS |
| **Rede** | 100 Mbps | 1 Gbps |

### Sistemas Operacionais Suportados

| OS | Versão | Suporte |
|----|--------|---------|
| **Ubuntu** | 20.04, 22.04, 24.04 | ✅ Completo |
| **Debian** | 10, 11, 12 | ✅ Completo |
| **CentOS** | 7, 8, Stream 9 | ✅ Completo |
| **RHEL** | 7, 8, 9 | ✅ Completo |
| **Fedora** | 35+ | ✅ Completo |
| **macOS** | 12+ | ✅ Desenvolvimento |
| **Windows** | 10/11 (WSL2) | ⚠️ Via WSL2 |

### Desenvolvimento Local

| Requisito | Versão |
|-----------|--------|
| **Node.js** | 20 LTS (obrigatório) |
| **npm** | 10+ |
| **Git** | 2.x |
| **RAM** | 4GB+ |
| **Disco** | 10GB |

---

## 🚀 Instalação Rápida

### Método 1: Instalador Automático (Recomendado)

```bash
# Download do instalador
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh

# Executar com sudo
sudo bash auto-install.sh

# Seguir o menu interativo (8 opções)
```

### Método 2: Modo Não-Interativo

```bash
# VPS completo com SSL
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl

# Apenas Docker
sudo bash auto-install.sh --mode docker

# Desenvolvimento local
sudo bash auto-install.sh --mode localhost
```

### Método 3: Docker Compose Manual

```bash
# Clone
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# Configure .env
cp .env.example .env
nano .env

# Build e start
docker-compose up -d --build

# Verificar
docker-compose ps
```

### Método 4: Desenvolvimento Local

```bash
# Clone
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay

# Instalar dependências
npm install

# Configurar ambiente
cp .env.example .env

# Executar
npm run dev

# Acesse: http://localhost:5173
```

### Menu do Instalador v8.7.0

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                 📦 OMNIFLOW CONNECT PAY - INSTALADOR v8.7.0                  ║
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

### Argumentos CLI do Instalador

| Argumento | Descrição | Exemplo |
|-----------|-----------|---------|
| `--mode` | Modo de instalação | `vps`, `docker`, `localhost`, `portainer`, `cpanel`, `virtualbox`, `diagnose` |
| `--domain` | Domínio para configurar | `meusite.com` |
| `--email` | Email para SSL | `admin@meusite.com` |
| `--ssl` | Instalar certificado SSL | (flag) |
| `--portainer` | Incluir Portainer | (flag) |
| `--repo` | URL do repositório | `https://github.com/...` |
| `--help` | Mostrar ajuda | (flag) |

---

## ⚙️ Configuração Inicial

### Variáveis de Ambiente

O arquivo `.env` é configurado automaticamente pelo Lovable Cloud:

```env
# Lovable Cloud (configurado automaticamente)
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua-chave-publica
VITE_SUPABASE_PROJECT_ID=seu-project-id

# Produção
NODE_ENV=production
```

### Primeiro Acesso

1. **Acesse a aplicação** no seu domínio ou `http://localhost:5173`
2. **Clique em "Criar Conta"** ou "Começar Agora"
3. **Preencha seus dados** (email, senha, nome completo)
4. **Primeiro usuário = Super Admin** automaticamente
5. **Wizard de Setup** será exibido para configuração inicial

### Configuração do Super Admin

Após o primeiro login, configure:

1. **Informações da Empresa** - Nome, CNPJ, endereço
2. **Marca/Branding** - Logo, cores, favicon
3. **Planos** - Preços, limites, features
4. **Gateways de Pagamento** - Stripe, Mercado Pago, etc.
5. **Landing Page** - Textos, imagens, CTAs

---

## 📁 Estrutura do Projeto

```
omniflow/
├── 📁 src/                          # Código fonte frontend
│   ├── 📁 components/               # Componentes React
│   │   ├── 📁 ui/                   # shadcn/ui (Button, Card, Dialog, etc.)
│   │   ├── 📁 admin/                # Componentes de administração
│   │   ├── 📁 auth/                 # Autenticação (PasswordStrength, etc.)
│   │   ├── 📁 channels/             # Canais de comunicação
│   │   ├── 📁 chat/                 # Chat interno e configurações
│   │   ├── 📁 chatbot/              # Configurações de IA/Chatbot
│   │   ├── 📁 contacts/             # Gestão de contatos
│   │   ├── 📁 dashboard/            # Métricas e gráficos
│   │   ├── 📁 invoices/             # Faturas e cobrança
│   │   ├── 📁 payments/             # Gateways de pagamento
│   │   ├── 📁 plans/                # Planos de assinatura
│   │   ├── 📁 queues/               # Filas de atendimento
│   │   ├── 📁 reports/              # Exportação de relatórios
│   │   ├── 📁 settings/             # Configurações gerais
│   │   ├── 📁 skeletons/            # Loading states
│   │   ├── 📁 theme/                # Efeitos visuais (snow, confetti)
│   │   ├── 📁 tickets/              # Sistema de tickets
│   │   └── 📁 users/                # Gestão de usuários
│   ├── 📁 pages/                    # Páginas/Rotas (59 páginas)
│   ├── 📁 hooks/                    # Custom hooks React
│   │   ├── useAuth.tsx              # Autenticação
│   │   ├── useBranding.tsx          # Marca branca
│   │   ├── useLanguage.tsx          # i18n
│   │   ├── useNotifications.tsx     # Notificações
│   │   ├── usePresence.tsx          # Status online
│   │   └── useTheme.tsx             # Temas
│   ├── 📁 integrations/             # Integrações
│   │   └── 📁 supabase/             # Cliente Supabase (auto-gerado)
│   ├── 📁 i18n/                     # Internacionalização (25+ idiomas)
│   │   └── 📁 translations/         # Arquivos de tradução
│   ├── 📁 lib/                      # Utilitários
│   │   ├── utils.ts                 # Helpers gerais
│   │   ├── logger.ts                # Sistema de logs
│   │   └── security.ts              # Funções de segurança
│   ├── App.tsx                      # Componente raiz
│   ├── main.tsx                     # Entry point
│   └── index.css                    # Estilos globais (Tailwind)
│
├── 📁 supabase/                     # Configuração Lovable Cloud
│   ├── config.toml                  # Configuração do projeto
│   └── 📁 functions/                # Edge Functions (25+)
│       ├── 📁 _shared/              # Módulos compartilhados
│       ├── ai-chatbot/              # Chatbot com IA
│       ├── ai-suggestions/          # Sugestões de resposta
│       ├── asaas-webhook/           # Webhook Asaas
│       ├── create-tenant/           # Criar tenant
│       ├── create-user/             # Criar usuário
│       ├── evolution-webhook/       # Webhook Evolution API
│       ├── execute-broadcast/       # Disparo em massa
│       ├── facebook-webhook/        # Webhook Facebook
│       ├── init-checkout/           # Iniciar pagamento
│       ├── mercadopago-webhook/     # Webhook Mercado Pago
│       ├── send-evolution-message/  # Enviar via Evolution
│       ├── send-facebook-message/   # Enviar via Facebook
│       ├── send-instagram-message/  # Enviar via Instagram
│       ├── send-telegram-message/   # Enviar via Telegram
│       ├── send-waba-message/       # Enviar via WABA
│       ├── signup-user/             # Registro de usuário
│       ├── stripe-webhook/          # Webhook Stripe
│       ├── telegram-webhook/        # Webhook Telegram
│       ├── test-gateway/            # Testar gateway
│       └── waba-webhook/            # Webhook WhatsApp
│
├── 📁 scripts/                      # Scripts de automação
│   ├── auto-install.sh              # Instalador automático v8.7.0
│   ├── backup.sh                    # Backup automático
│   ├── restore.sh                   # Restauração
│   ├── update.sh                    # Atualização
│   ├── diagnose.sh                  # Diagnóstico
│   ├── health-check.sh              # Verificação de saúde
│   └── setup-ssl.sh                 # Configuração SSL
│
├── 📁 public/                       # Arquivos públicos
│   ├── favicon.ico                  # Favicon
│   ├── robots.txt                   # SEO
│   └── webchat.js                   # Widget de chat
│
├── 📄 Dockerfile                    # Build Docker
├── 📄 docker-compose.yml            # Orquestração
├── 📄 nginx.conf                    # Configuração Nginx
├── 📄 vite.config.ts                # Configuração Vite
├── 📄 tailwind.config.ts            # Configuração Tailwind
├── 📄 tsconfig.json                 # TypeScript config
│
├── 📚 DOCUMENTAÇÃO
├── 📄 README.md                     # Este arquivo
├── 📄 INSTALLATION.md               # Guia de instalação
├── 📄 PAGES_DOCUMENTATION.md        # Documentação de páginas
├── 📄 API_REFERENCE.md              # Referência de APIs
├── 📄 SECURITY_GUIDE.md             # Guia de segurança
├── 📄 USER_MANUAL.md                # Manual do usuário
├── 📄 TROUBLESHOOTING.md            # Solução de problemas
├── 📄 CHANGELOG.md                  # Histórico de versões
└── 📄 CONTRIBUTING.md               # Guia de contribuição
```

---

## 🔌 APIs e Edge Functions

### Visão Geral

Base URL: `https://[PROJECT_ID].supabase.co/functions/v1/`

### Autenticação

```http
Authorization: Bearer <SUPABASE_ANON_KEY>
Content-Type: application/json
```

### Lista de Edge Functions

| Função | Método | Descrição |
|--------|--------|-----------|
| `signup-user` | POST | Registro de novos usuários |
| `create-user` | POST | Criação de usuário por admin |
| `create-tenant` | POST | Criação de tenant |
| `waba-webhook` | POST/GET | Webhook WhatsApp Business |
| `send-waba-message` | POST | Enviar mensagem WhatsApp |
| `telegram-webhook` | POST | Webhook Telegram |
| `send-telegram-message` | POST | Enviar mensagem Telegram |
| `facebook-webhook` | POST/GET | Webhook Facebook |
| `send-facebook-message` | POST | Enviar mensagem Facebook |
| `send-instagram-message` | POST | Enviar DM Instagram |
| `evolution-webhook` | POST | Webhook Evolution API |
| `send-evolution-message` | POST | Enviar via Evolution |
| `ai-chatbot` | POST | Chatbot com IA |
| `ai-suggestions` | POST | Sugestões de resposta |
| `stripe-webhook` | POST | Webhook Stripe |
| `mercadopago-webhook` | POST | Webhook Mercado Pago |
| `asaas-webhook` | POST | Webhook Asaas |
| `init-checkout` | POST | Iniciar checkout |
| `execute-broadcast` | POST | Disparo em massa |
| `test-gateway` | POST | Testar gateway |

### Exemplo: Enviar Mensagem

```bash
curl -X POST \
  'https://[PROJECT_ID].supabase.co/functions/v1/send-telegram-message' \
  -H 'Authorization: Bearer [ANON_KEY]' \
  -H 'Content-Type: application/json' \
  -d '{
    "channel_id": "uuid-do-canal",
    "chat_id": "123456789",
    "text": "Olá! Como posso ajudar?"
  }'
```

**Documentação completa**: [API_REFERENCE.md](API_REFERENCE.md)

---

## 🔐 Segurança

### Camadas de Proteção

```
┌─────────────────────────────────────────────────────────┐
│                     CAMADAS DE SEGURANÇA                 │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  🔒 Camada 1: FIREWALL (UFW/iptables)                   │
│     └─ Portas 80, 443, 22 apenas                        │
│                                                         │
│  🔒 Camada 2: NGINX (Reverse Proxy)                     │
│     ├─ SSL/TLS obrigatório                              │
│     ├─ Rate limiting por endpoint                       │
│     ├─ Headers de segurança (CSP, HSTS, X-Frame)        │
│     └─ Proteção contra DDoS básico                      │
│                                                         │
│  🔒 Camada 3: APLICAÇÃO (React)                         │
│     ├─ Validação de inputs (Zod)                        │
│     ├─ Sanitização de dados                             │
│     └─ CSRF protection                                  │
│                                                         │
│  🔒 Camada 4: BACKEND (Edge Functions)                  │
│     ├─ Autenticação JWT                                 │
│     ├─ Validação de webhooks (assinaturas)              │
│     └─ Rate limiting por função                         │
│                                                         │
│  🔒 Camada 5: BANCO DE DADOS (PostgreSQL)               │
│     ├─ Row Level Security (RLS)                         │
│     ├─ Isolamento multi-tenant                          │
│     └─ Encryption at rest                               │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

### Row Level Security (RLS)

```sql
-- Exemplo: Tickets isolados por tenant
CREATE POLICY "Tickets do próprio tenant"
ON public.tickets
FOR ALL
USING (
  tenant_id = (SELECT tenant_id FROM user_roles WHERE user_id = auth.uid())
);
```

### Checklist de Segurança

- ✅ HTTPS obrigatório em produção
- ✅ RLS em todas as tabelas sensíveis
- ✅ Validação de webhooks com assinatura
- ✅ Rate limiting configurado
- ✅ Logs de auditoria habilitados
- ✅ Backups automáticos diários

**Guia completo**: [SECURITY_GUIDE.md](SECURITY_GUIDE.md)

---

## 🚀 Deploy em Produção

### Deploy via Lovable

1. Abra o projeto no Lovable
2. Clique em **Share → Publish**
3. Configure domínio personalizado (opcional)

### Deploy em VPS

```bash
# Usando instalador
sudo bash auto-install.sh --mode vps --domain meusite.com --email admin@meusite.com --ssl

# Ou manualmente
docker-compose -f docker-compose.yml up -d --build
```

### Comandos de Manutenção

```bash
# Após instalação v8.7.0
omniflow-update          # Atualizar aplicação
omniflow-backup          # Criar backup
omniflow-health          # Verificar saúde
omniflow-diagnose        # Diagnosticar problemas

# PM2
pm2 status               # Ver status
pm2 logs omniflow        # Ver logs
pm2 restart omniflow     # Reiniciar

# Docker
docker-compose ps        # Status containers
docker-compose logs -f   # Logs em tempo real
docker-compose restart   # Reiniciar
```

---

## 📚 Documentação Completa

### 📖 Manual do Usuário
- **[USER_MANUAL.md](USER_MANUAL.md)** - Guia completo de uso do sistema

### 🔧 Instalação e Deploy
- **[INSTALLATION.md](INSTALLATION.md)** - Instalação passo a passo
- **[DEPLOY.md](DEPLOY.md)** - Deploy em produção
- **[HTTPS_SETUP.md](HTTPS_SETUP.md)** - Configuração SSL
- **[MANUAL_INSTALL_CPANEL.md](MANUAL_INSTALL_CPANEL.md)** - Instalação cPanel
- **[MANUAL_INSTALL_VIRTUALBOX.md](MANUAL_INSTALL_VIRTUALBOX.md)** - VirtualBox
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Solução de problemas

### 📋 Referência Técnica
- **[PAGES_DOCUMENTATION.md](PAGES_DOCUMENTATION.md)** - Todas as 59 páginas
- **[API_REFERENCE.md](API_REFERENCE.md)** - APIs e Edge Functions
- **[SECURITY_GUIDE.md](SECURITY_GUIDE.md)** - Segurança e RLS

### 💳 Integrações
- **[BILLING_SYSTEM.md](BILLING_SYSTEM.md)** - Sistema de faturamento
- **[WEBHOOK_SETUP_GUIDE.md](WEBHOOK_SETUP_GUIDE.md)** - Configuração webhooks
- **[INTEGRATION_GUIDE.md](INTEGRATION_GUIDE.md)** - Guia de integrações
- **[EVOLUTION_API_SETUP.md](EVOLUTION_API_SETUP.md)** - Evolution API
- **[TWILIO_WHATSAPP_SETUP.md](TWILIO_WHATSAPP_SETUP.md)** - Twilio WhatsApp

### 👥 Contribuição
- **[CONTRIBUTING.md](CONTRIBUTING.md)** - Como contribuir
- **[CHANGELOG.md](CHANGELOG.md)** - Histórico de versões

---

## 🤝 Contribuindo

Contribuições são bem-vindas! Siga o [Guia de Contribuição](CONTRIBUTING.md).

```bash
# 1. Fork o projeto
# 2. Clone seu fork
git clone https://github.com/seu-usuario/omniflow-connect-pay.git

# 3. Crie uma branch
git checkout -b feature/nova-feature

# 4. Faça suas alterações
# 5. Commit (Conventional Commits)
git commit -m "feat: adiciona nova feature"

# 6. Push e Pull Request
git push origin feature/nova-feature
```

---

## 🗺️ Roadmap

### Em Desenvolvimento
- [ ] App Mobile (React Native)
- [ ] API Pública REST documentada
- [ ] Integração HubSpot/Pipedrive
- [ ] Templates avançados de mensagem

### Planejado
- [ ] Relatórios customizáveis
- [ ] Automações no-code
- [ ] Integração com ERPs
- [ ] Voice calls (VOIP)

---

## 🆘 Suporte

> ⚠️ **Não oferecemos suporte técnico** para instalação ou configuração.

### Recursos de Autoajuda

1. **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Problemas comuns
2. **[USER_MANUAL.md](USER_MANUAL.md)** - Como usar o sistema
3. **Issues do GitHub** - Reportar bugs

### Assistente IA

Use IA para ajudar na instalação:

1. Acesse [Google Gemini](https://gemini.google.com/) ou [Claude](https://claude.ai/)
2. Cole a documentação (INSTALLATION.md, TROUBLESHOOTING.md)
3. Faça suas perguntas específicas

---

## 📄 Licença

Este projeto é licenciado sob a [Licença MIT](LICENSE).

```
MIT License

Copyright (c) 2024-2026 OmniFlow

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction...
```

---

<div align="center">

**Feito com ❤️ usando [Lovable](https://lovable.dev)**

[![GitHub Stars](https://img.shields.io/github/stars/Edton180/omniflow-connect-pay?style=social)](https://github.com/Edton180/omniflow-connect-pay)

**OmniFlow v8.7.0** | © 2024-2026

</div>
