# 🚀 OmniFlow v9.2 - Plataforma Multi-Tenant de Atendimento

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-18-61DAFB.svg)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6.svg)](https://www.typescriptlang.org/)
[![Lovable](https://img.shields.io/badge/Built%20with-Lovable-ff69b4.svg)](https://lovable.dev)
[![Version](https://img.shields.io/badge/version-9.2.0-green.svg)](CHANGELOG.md)

Sistema completo de atendimento multi-tenant com suporte a múltiplos canais (WhatsApp, Email, Telegram, Instagram, Facebook, WebChat) e gestão de tickets, PDV profissional, CRM e automações N8N.

---

## ✨ Features Principais

### Multi-tenant & Roles
- ✅ Sistema completo multi-tenant com isolamento via RLS
- ✅ Super Admin, Tenant Admin e Agent roles
- ✅ Gestão de tenants, planos e assinaturas

### Atendimento Omnichannel
- ✅ **WhatsApp Business API (WABA)** — Cloud API v24.0
- ✅ **Evolution API v2** — WhatsApp não-oficial
- ✅ **Twilio WhatsApp** — Content API
- ✅ **Telegram** — Bot API com webhooks
- ✅ **Instagram** — Direct Messages via Graph API v24.0
- ✅ **Facebook** — Messenger Platform v24.0
- ✅ **WebChat v3.2** — Widget com CORS fix, dedup por ID, preview inline
- ✅ **Email** — SMTP configurável por tenant

### PDV Profissional (v9.0+)
- ✅ 3 painéis: Catálogo, Itens, Pagamento
- ✅ Abertura/fechamento de caixa com saldo
- ✅ Sangrias e suprimentos
- ✅ Split payment (múltiplas formas)
- ✅ Barcode scanner via teclado
- ✅ Atalhos: Alt+P, Alt+N, F2
- ✅ Cupom Fiscal NFC-e com QR Code e Lei 12.741
- ✅ Recibo não fiscal com assinatura
- ✅ Estoque por loja com transferências
- ✅ Relatórios fiscais com filtros e export CSV

### Automação N8N (v9.2)
- ✅ 20+ eventos: tickets, mensagens, contatos, tags, faturas, filas
- ✅ Log de execuções de webhook
- ✅ Documentação inline completa
- ✅ Segurança via API Key por tenant

### Pagamentos Integrados
- ✅ **ASAAS**, **Mercado Pago**, **Stripe**, **PayPal**
- ✅ Pagamento Manual com comprovantes
- ✅ Planos e assinaturas recorrentes
- ✅ Sistema de faturas automático
- ✅ Dashboard de receita

### Marca Branca (White Label)
- ✅ Logo, cores, favicon customizáveis
- ✅ Landing page editor com 7 abas (preview + sem preview)
- ✅ Domínio personalizado
- ✅ SEO: meta tags, OG images
- ✅ Export/import de configuração via JSON

### Inteligência Artificial
- ✅ **Lovable AI** integrado (sem API key)
- ✅ Sugestões de respostas, resumo, análise de sentimento
- ✅ Base de conhecimento por tenant

### Google Calendar (v9.0+)
- ✅ Sincronização de agendamentos
- ✅ OAuth2 com Client ID/Secret
- ✅ Status de conexão visual

### Dashboard & Analytics
- ✅ Métricas em tempo real
- ✅ Relatórios de agentes, equipes, canais
- ✅ CSAT automático
- ✅ Logs de auditoria
- ✅ CRM Kanban integrado

## 🛠️ Stack Tecnológico

| Camada | Tecnologias |
|--------|-------------|
| **Frontend** | React 18, TypeScript, Vite, TailwindCSS, shadcn/ui, React Query |
| **Backend** | Lovable Cloud (PostgreSQL), Edge Functions, RLS, Realtime, Storage |
| **Infra** | Docker, Nginx, PM2, Node.js 20 LTS |

---

## 📦 Instalação

```bash
# Instalador automático
wget https://raw.githubusercontent.com/Edton180/omniflow-connect-pay/main/scripts/auto-install.sh
sudo bash auto-install.sh

# Docker
docker-compose up -d --build

# Desenvolvimento
npm install && npm run dev
```

Consulte [INSTALLATION.md](INSTALLATION.md) para guia completo.

---

## 📚 Documentação

- [USER_MANUAL.md](USER_MANUAL.md) — Manual do usuário
- [INSTALLATION.md](INSTALLATION.md) — Instalação passo a passo
- [DEPLOY.md](DEPLOY.md) — Deploy em produção
- [API_REFERENCE.md](API_REFERENCE.md) — Referência de APIs
- [SECURITY_GUIDE.md](SECURITY_GUIDE.md) — Guia de segurança
- [BILLING_SYSTEM.md](BILLING_SYSTEM.md) — Sistema de faturamento
- [CHANGELOG.md](CHANGELOG.md) — Histórico de versões

---

## 🔐 Segurança

- Row Level Security (RLS) em todas as tabelas
- Isolamento completo entre tenants
- HTTPS obrigatório em produção
- Rate limiting no Nginx
- Audit logs para rastreamento
- Validação de webhooks com assinatura

---

## 🤝 Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md).

---

## 📄 Licença

MIT — veja [LICENSE](LICENSE).
