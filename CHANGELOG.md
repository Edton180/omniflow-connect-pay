# 📋 Changelog - OmniFlow

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

---

## [8.7.0] - 2026-01-14

### 📚 Documentação Completa e Padronização

Release focada em documentação detalhada, padronização de código e preparação final para produção.

### ✨ Adicionado

#### Documentação
- **README.md** completamente reescrito com:
  - Arquitetura do sistema com diagramas ASCII
  - Stack tecnológico detalhado com versões
  - Requisitos de sistema por ambiente
  - Estrutura de diretórios comentada
  - Lista completa de Edge Functions
  - Camadas de segurança explicadas
  - Roadmap atualizado
  
- **Diagramas de Fluxo**:
  - Arquitetura completa do sistema
  - Fluxo de mensagem (cliente → agente)
  - Camadas de segurança

#### Edge Functions
- Todas 25+ edge functions padronizadas para v8.7.0
- Headers de versão consistentes
- Imports unificados:
  ```typescript
  import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
  import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
  ```

### 🔧 Melhorado

- **Instalador v8.7.0**: Atualizado com novas opções
- **Badges**: Todos os badges atualizados para v8.7.0
- **Documentação de APIs**: Exemplos práticos com curl
- **Troubleshooting**: Soluções mais detalhadas

### 📝 Documentação Atualizada

| Arquivo | Descrição |
|---------|-----------|
| `README.md` | Documentação principal completa |
| `CHANGELOG.md` | Histórico detalhado |
| `INSTALLATION.md` | Guia de instalação |
| `API_REFERENCE.md` | Referência de APIs |
| `SECURITY_GUIDE.md` | Guia de segurança |
| `USER_MANUAL.md` | Manual do usuário |
| `TROUBLESHOOTING.md` | Solução de problemas |
| `CONTRIBUTING.md` | Guia de contribuição |
| `PAGES_DOCUMENTATION.md` | Documentação de páginas |

---

## [8.6.4] - 2026-01-13

### 🚀 Otimização Completa para Produção

Release focada em padronização total de edge functions, estabilidade de APIs e documentação.

### 🔧 Padronização de Edge Functions

Todas as 25+ edge functions foram atualizadas para usar versões consistentes:

```typescript
// Padrão OBRIGATÓRIO para todas edge functions:
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
```

**Edge Functions Atualizadas:**
- `ai-chatbot` - v8.6.4
- `ai-suggestions` - v8.6.4
- `waba-webhook` - v8.6.4
- `telegram-webhook` - v8.6.4
- `facebook-webhook` - v8.6.4
- `send-waba-message` - v8.6.4
- `send-telegram-message` - v8.6.4
- `send-telegram-media` - v8.6.4
- `send-instagram-message` - v8.6.4
- `send-facebook-message` - v8.6.4
- `send-auto-message` - v8.6.4
- `execute-broadcast` - v8.6.4
- `init-checkout` - v8.6.4
- `test-gateway` - v8.6.4
- `asaas-webhook` - v8.6.4
- `stripe-webhook` - v8.6.4
- `mercadopago-webhook` - v8.6.4

### ✨ Melhorias

- **Estabilidade**: Todas funções agora usam Deno 0.208.0 (última estável)
- **Compatibilidade**: Supabase-JS 2.74.0 em todas funções
- **Documentação**: Headers de versão adicionados em todas funções
- **Timeout Handling**: Implementado em todas chamadas de API externas
- **Error Handling**: Padronizado retorno 200 em webhooks para evitar retry loops

### 🔒 Segurança

- Validação de assinatura em todos webhooks de pagamento
- Idempotency checks em processamento de pagamentos
- Rate limiting configurado por provedor

---

## [8.6.3] - 2026-01-13

### 🔧 Varredura Completa de Produção

Release focada em correções definitivas de roles, padronização de edge functions e preparação para produção.

### 🐛 Corrigido

- **BUG CRÍTICO - super_admin**: Correção definitiva para evitar que novos usuários recebam role `super_admin`
  - Implementada verificação com `count` ao invés de `select` para evitar false negatives
  - Adicionado double-check para prevenir race conditions
  - Primeiro usuário é GARANTIDAMENTE o único super_admin
- **Deno STD Version**: Padronização de todas edge functions para `deno.land/std@0.208.0`
- **Supabase-JS Version**: Padronização para `supabase-js@2.74.0` em TODAS as funções

### ✨ Melhorado

- **signup-user**: Lógica reescrita para garantir integridade de roles
- **create-user**: Atualizada versão de imports
- **send-evolution-message**: Atualizado para v8.6.3
- **evolution-webhook**: Atualizado para v8.6.3
- **_shared/index.ts**: Atualizado para v8.6.3

### 🔒 Segurança

- Verificação dupla de super_admin antes de atribuir role
- Race condition handling na criação do primeiro usuário
- Fallback para role 'user' caso race condition seja detectada

---

## [8.6.2] - 2026-01-12

### 🔧 Varredura Completa e Correções de Produção

### 🐛 Corrigido

- **BUG CRÍTICO - Roles**: Novos usuários não recebiam mais role `super_admin` incorretamente
- **LandingPage PGRST116**: Corrigido erro quando não há configurações da landing page
- **useAuth.tsx**: Removida verificação client-side de super_admin
- **Auth.tsx**: Signup agora usa edge function para criação segura
- **Signup.tsx**: Cadastro completo agora usa edge function `signup-user`

### ✨ Adicionado

- **signup-user Edge Function**: Nova edge function para registro seguro de usuários
- **Fallback Settings**: Landing page exibe configurações padrão quando não há dados

---

## [8.6.1] - 2026-01-12

### 🔧 Correções Críticas

### 🐛 Corrigido

- **Bug de Roles**: Corrigido erro "violates RLS policy" ao atualizar roles
- **UserManagement**: Atualização usa edge function para bypass de RLS
- **send-evolution-message**: Adicionado `break` faltando no case "text"
- **evolution-webhook**: Atualizado supabase-js de 2.7.1 para 2.74.0
- **Políticas RLS**: Corrigidas 5 políticas permissivas

### ✨ Adicionado

- **twilio_templates**: Nova tabela para templates do Twilio Content API
- **create-user action=update**: Suporte a atualização de usuários

---

## [8.6.0] - 2026-01-10

### 🚀 Consolidação e Melhorias Gerais

### ✨ Adicionado

- **Shared Utilities**: Novo módulo `_shared/index.ts` com re-exports organizados
- **Twilio Content API**: Nova edge function `manage-twilio-templates`
- **Skeleton Loaders**: Componentes de loading para TicketList, Dashboard, etc.
- **AI Chatbot Enhanced**: Integração completa com base de conhecimento
- **Instagram API v21.0**: Suporte completo para DMs

### 🔄 Alterado

- Padronização de imports em todas edge functions
- AI Chatbot usa base de conhecimento para respostas contextuais
- Atualização do modelo padrão de IA

---

## [8.5.0] - 2026-01-09

### 🔧 APIs e Integrações Atualizadas

### ✨ Adicionado

- **Evolution API v2**: Suporte completo
- **Twilio WhatsApp**: Validação de assinatura HMAC-SHA1
- **Instagram Graph API v21.0**: Edge function dedicada
- **Multi-provider Broadcast**: WABA, Evolution, Twilio, Telegram, Instagram, Facebook

### 🔄 Alterado

- Facebook Graph API atualizada para v21.0
- Evolution API payloads corrigidos conforme documentação v2
- Rate limiting dinâmico por provedor no broadcast

---

## [8.4.0] - 2026-01-08

### 📱 Evolution API e Twilio

### ✨ Adicionado

- Integração Evolution API para WhatsApp
- Integração Twilio WhatsApp
- Edge functions para ambos provedores
- Webhooks para ambos provedores

---

## [8.3.0] - 2026-01-01

### 🔧 Correção Definitiva dos Instaladores

Correções críticas nos scripts de instalação.

### ✨ Adicionado

- Verificação de reboot pendente
- Leitura robusta de menu com `read </dev/tty`
- Reset de cores com `tput init`
- Script `omniflow-diagnose`

### 🔄 Alterado

- Removido `set -e` de todos os scripts
- Menu agora tem 7 opções
- `DEBIAN_FRONTEND=noninteractive` em instalações apt

### 🐛 Corrigido

- ENTER não funcionando no menu
- Menu em loop infinito
- Falhas silenciosas durante instalação

---

## [8.2.0] - 2025-12-20

### 🔧 Melhorias PM2 e Node.js 20

### ✨ Adicionado

- Suporte a Node.js 20 LTS
- PM2 com `ecosystem.config.js`
- Limite de memória 500MB configurado
- Logs estruturados

---

## [8.1.0] - 2025-12-15

### 🔐 Melhorias de Segurança

### ✨ Adicionado

- Rate limiting avançado no Nginx por endpoint
- Headers de segurança aprimorados (CSP, HSTS)
- Proteção contra brute force

---

## [8.0.0] - 2025-12-01

### 🎉 Major Update

### ✨ Adicionado

- Sistema de avaliação de atendimento (CSAT)
- CRM Kanban integrado
- Broadcast de mensagens em massa
- Dashboard de ranking de agentes
- Relatórios financeiros exportáveis

### 🔐 Segurança

- Audit logs para todas as ações
- Validação de webhooks com assinatura
- RLS policies aprimoradas

---

## [7.0.0] - 2025-11-15

### 🚀 Sistema de Avaliação e CRM

### ✨ Adicionado

- Sistema CSAT automático
- Kanban de leads
- Notas por contato
- Tags de contatos

---

## [6.0.0] - 2025-10-01

### 📦 Instalador Profissional Multi-Plataforma

### ✨ Adicionado

- Instalador automático v6.0 com menu interativo
- Suporte multi-OS (Ubuntu, Debian, CentOS, RHEL, Fedora, macOS)
- 6 modos de instalação
- Scripts de manutenção
- Comandos globais
- Backup automático diário

### 🔧 Infraestrutura

- Docker + Docker Compose v2
- Nginx com configuração otimizada
- SSL automático com Let's Encrypt
- Firewall configurado

---

## [5.0.0] - 2025-08-15

### 💳 Sistema de Pagamentos Completo

### ✨ Adicionado

- Gateway ASAAS
- Gateway Mercado Pago
- Gateway Stripe
- Gateway PayPal
- Pagamento Manual
- Sistema de planos e assinaturas
- Geração automática de faturas
- Dashboard de receita

---

## [4.0.0] - 2025-07-01

### 📱 Integrações de Canais

### ✨ Adicionado

- WhatsApp Business API (Cloud API)
- Telegram Bot API
- Instagram Direct (Graph API)
- Facebook Messenger
- WebChat widget
- Email SMTP por tenant

---

## [3.0.0] - 2025-05-15

### 🎫 Sistema de Tickets

### ✨ Adicionado

- Gestão completa de tickets
- Chat em tempo real (WebSocket)
- Status e prioridades
- Atribuição automática (round-robin)
- Filas customizáveis
- SLA por fila
- Notas privadas

---

## [2.0.0] - 2025-04-01

### 🏢 Multi-tenant e Autenticação

### ✨ Adicionado

- Sistema multi-tenant com RLS
- Super Admin, Tenant Admin, Agent
- Autenticação segura
- Marca branca por tenant
- Landing page editável

---

## [1.0.0] - 2025-01-15

### 🎉 Release Inicial

Primeira versão estável do OmniFlow - Plataforma Multi-Tenant de Atendimento.

#### Multi-tenant & Autenticação
- Sistema completo multi-tenant com isolamento de dados via RLS
- Três níveis de usuários: Super Admin, Tenant Admin e Agent
- Gestão de tenants pelo Super Admin
- Autenticação segura com confirmação automática de email
- Logs de auditoria para rastreamento de ações

#### Atendimento Omnichannel
- Integração com WhatsApp Business API
- Integração com Telegram via Bot API
- Integração com Instagram Direct
- Integração com Facebook Messenger
- WebChat personalizável
- SMTP configurável por tenant

#### Sistema de Tickets
- Gestão completa de atendimentos
- Chat em tempo real via WebSocket
- Histórico completo de mensagens
- Status configuráveis
- Prioridades
- Atribuição automática de agentes
- Notas privadas entre agentes

#### Infraestrutura
- Docker + Docker Compose
- Nginx como reverse proxy
- Multi-stage builds otimizados
- Health checks automáticos
- Scripts de backup e restauração
- SSL/HTTPS com Let's Encrypt

---

## Convenção de Commits

Este projeto segue [Conventional Commits](https://www.conventionalcommits.org/):

| Tipo | Descrição |
|------|-----------|
| `feat` | Nova funcionalidade |
| `fix` | Correção de bug |
| `docs` | Documentação |
| `style` | Formatação (sem mudança de código) |
| `refactor` | Refatoração |
| `test` | Testes |
| `chore` | Manutenção |

---

**Mantido por**: [OmniFlow Team](https://github.com/Edton180/omniflow-connect-pay)
