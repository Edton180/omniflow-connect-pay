# 🚀 OmniFlow v9.7 - Plataforma Multi-Tenant de Atendimento

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-18-61DAFB.svg)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6.svg)](https://www.typescriptlang.org/)
[![Lovable](https://img.shields.io/badge/Built%20with-Lovable-ff69b4.svg)](https://lovable.dev)
[![Version](https://img.shields.io/badge/version-9.7.0-green.svg)](CHANGELOG.md)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED.svg)](docker-compose.yml)
[![Node](https://img.shields.io/badge/Node.js-20%20LTS-339933.svg)](https://nodejs.org/)

Sistema completo de atendimento multi-tenant com suporte a múltiplos canais (WhatsApp, Email, Telegram, Instagram, Facebook, WebChat), PDV profissional, CRM, automações N8N/Typebot, **IA multi-modelo integrada** e gestão financeira.

---

## 🏗️ Arquitetura do Sistema

```
┌─────────────────────────────────────────────────────────┐
│                    Frontend (React/Vite)                 │
│  ┌───────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐ │
│  │ Dashboard  │ │ Tickets  │ │   PDV    │ │   CRM     │ │
│  └───────────┘ └──────────┘ └──────────┘ └───────────┘ │
├─────────────────────────────────────────────────────────┤
│               Lovable Cloud / Supabase                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐ │
│  │PostgreSQL│ │Edge Funcs│ │ Realtime │ │  Storage  │ │
│  │  + RLS   │ │  (Deno)  │ │WebSocket │ │  (Files)  │ │
│  └──────────┘ └──────────┘ └──────────┘ └───────────┘ │
├─────────────────────────────────────────────────────────┤
│                  Integrações Externas                    │
│  WhatsApp · Telegram · Instagram · Facebook · Email     │
│  Stripe · MercadoPago · Asaas · PayPal · N8N · Typebot  │
│  Lovable AI · Gemini · GPT-5 · DeepSeek · Mistral      │
└─────────────────────────────────────────────────────────┘
```

---

## ✨ Features Principais

### Multi-tenant & Roles
- ✅ Isolamento completo via Row Level Security (RLS)
- ✅ Super Admin, Tenant Admin e Agent roles
- ✅ Gestão de tenants, planos e assinaturas
- ✅ Logs de auditoria com triggers automáticos

### Inteligência Artificial Multi-Modelo
- ✅ **Lovable AI Gateway** — Acesso unificado a 9+ modelos sem API key externa
- ✅ **Google Gemini** — 3.1 Pro, 3 Flash, 2.5 Pro/Flash/Flash-Lite
- ✅ **OpenAI GPT** — 5.2, 5, 5 Mini, 5 Nano
- ✅ **Mapeamento Canal × Modelo** — Modelo de IA específico por canal
- ✅ **Raciocínio avançado** — Reasoning com níveis configuráveis (low/medium/high)
- ✅ **Fallback automático** — Cadeia de fallback entre provedores
- ✅ **Base de conhecimento** — FAQs e documentos para contexto
- ✅ **Sugestões e sumarização** — Assistente de mensagens para agentes
- ✅ **Provedores externos** — OpenAI, Google Gemini, xAI Grok via API key do tenant

### Atendimento Omnichannel
- ✅ **WhatsApp Business API (WABA)** — Cloud API v24.0
- ✅ **Evolution API v2** — WhatsApp não-oficial
- ✅ **Twilio WhatsApp** — Content API
- ✅ **Telegram** — Bot API com webhooks automáticos
- ✅ **Instagram** — Direct Messages via Graph API v24.0
- ✅ **Facebook** — Messenger Platform v24.0
- ✅ **WebChat v3.2** — Widget com CORS, dedup, preview inline
- ✅ **Email** — SMTP configurável por tenant

### PDV Profissional (v9.0+)
- ✅ 3 painéis: Catálogo, Itens, Pagamento
- ✅ Abertura/fechamento de caixa com saldo
- ✅ Sangrias e suprimentos com motivo
- ✅ Split payment (múltiplas formas)
- ✅ Barcode scanner via teclado
- ✅ Cupom Fiscal NFC-e com QR Code e Lei 12.741
- ✅ Recibo não fiscal com assinatura
- ✅ Estoque por loja com transferências
- ✅ Relatórios fiscais com filtros e export CSV

### Automação N8N (v9.2)
- ✅ 20+ eventos: tickets, mensagens, contatos, tags, faturas, filas
- ✅ Log de execuções de webhook
- ✅ Segurança via API Key por tenant

### Pagamentos Integrados
- ✅ **ASAAS**, **Mercado Pago**, **Stripe**, **PayPal**
- ✅ Pagamento Manual com comprovantes
- ✅ Planos e assinaturas recorrentes
- ✅ Sistema de faturas automático
- ✅ Dashboard de receita

### Marca Branca (White Label) — v9.6
- ✅ Logo, cores, favicon customizáveis
- ✅ Landing page editor com 8 abas (conteúdo, recursos, depoimentos, **banners/carrossel**, CTA, links, estilo, SEO)
- ✅ **Carrossel de banners** na landing page com auto-rotação
- ✅ Domínio personalizado
- ✅ SEO: meta tags, OG images
- ✅ Export/import de configuração via JSON
- ✅ Paletas de cores pré-definidas
- ✅ Tipografia customizável
- ✅ CSS customizado

### Inteligência Artificial
- ✅ **Lovable AI** integrado (sem API key)
- ✅ Sugestões de respostas, resumo, análise de sentimento
- ✅ Base de conhecimento por tenant

### Internacionalização (i18n)
- ✅ 27 idiomas suportados
- ✅ Detecção automática do idioma do navegador
- ✅ Seletor de idioma acessível em toda a interface

### Dashboard & Analytics
- ✅ Métricas em tempo real
- ✅ Relatórios de agentes, equipes, canais
- ✅ CSAT automático
- ✅ Logs de auditoria com triggers em tabelas-chave
- ✅ CRM Kanban integrado
- ✅ Temas globais sazonais com preview

## 🛠️ Stack Tecnológico

| Camada | Tecnologias |
|--------|-------------|
| **Frontend** | React 18, TypeScript 5, Vite, TailwindCSS, shadcn/ui, React Query, Framer Motion |
| **Backend** | Lovable Cloud (PostgreSQL 15+), Edge Functions (Deno), RLS, Realtime, Storage |
| **Infra** | Docker, Docker Compose, Nginx, PM2, Node.js 20 LTS, Certbot |

---

## 📦 Instalação

### Instalador Automático (Recomendado para VPS)

```bash
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh
```

O instalador interativo oferece:
- Detecção automática de OS (Ubuntu 20.04/22.04/24.04, Debian)
- Instalação de dependências (Node.js 20, Docker, Nginx, PM2)
- Configuração de Supabase (Cloud ou Self-Hosted)
- SSL automático via Certbot
- Menu com 8 opções de gerenciamento

### Docker

```bash
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
cp .env.example .env
# Edite .env com suas configurações
docker-compose up -d --build
```

### Desenvolvimento Local

```bash
git clone https://github.com/Edton180/omniflow-connect-pay.git
cd omniflow-connect-pay
npm install
npm run dev
```

### Primeiro Acesso

1. Acesse a aplicação no navegador
2. Crie a primeira conta — ela será automaticamente promovida a **Super Admin**
3. No painel Super Admin, crie o primeiro Tenant (empresa)
4. Configure os canais de atendimento desejados

---

## 📚 Documentação

| Documento | Descrição |
|-----------|-----------|
| [USER_MANUAL.md](USER_MANUAL.md) | Manual do usuário |
| [INSTALLATION.md](INSTALLATION.md) | Guia de instalação detalhado |
| [DEPLOY.md](DEPLOY.md) | Deploy em produção (VPS/Docker) |
| [API_REFERENCE.md](API_REFERENCE.md) | Referência de APIs e Edge Functions |
| [SECURITY_GUIDE.md](SECURITY_GUIDE.md) | Guia de segurança e RLS |
| [BILLING_SYSTEM.md](BILLING_SYSTEM.md) | Sistema de faturamento |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Erros comuns e soluções |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de versões |

---

## 🔐 Segurança

- Row Level Security (RLS) em **todas** as tabelas
- Isolamento completo entre tenants via `has_tenant_access()`
- HTTPS obrigatório em produção
- Rate limiting no Nginx (10 req/s por IP)
- Audit logs com triggers automáticos em tabelas-chave
- Validação de webhooks com assinatura e idempotência
- Segredos armazenados com criptografia
- Primeiro usuário auto-promovido a Super Admin

---

## 🤝 Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md).

---

## ⚠️ Aviso

Este software **NÃO inclui suporte técnico** para instalação ou configuração. Requer conhecimentos em Linux, Node.js, Docker, Nginx e PostgreSQL/Supabase.

**Apoie o projeto via PIX:** `046.469.472-85`

---

## 📄 Licença

MIT — veja [LICENSE](LICENSE).
